const { GoogleGenAI } = require('@google/genai');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');

const REQUEST_TIMEOUT_MS = 25000;
const TOTAL_BUDGET_MS = 75000;
let cachedClient = null;
let cachedApiKey = null;

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function getProviderStatus(error) {
  const status = error?.status ?? error?.statusCode ?? error?.code;
  const numeric = Number(status);
  return Number.isFinite(numeric) ? numeric : undefined;
}

function getProviderMessage(error) {
  if (typeof error?.message !== 'string') return '';
  try {
    const parsed = JSON.parse(error.message);
    return parsed?.error?.message || error.message;
  } catch {
    return error.message;
  }
}

function isTimeoutError(error) {
  return Boolean(error?.isTimeout || error?.name === 'AbortError' || /abort|timed out/i.test(error?.message || ''));
}

function getGeminiClient() {
  if (!env.GEMINI_API_KEY) {
    throw new AppError('GEMINI_API_KEY is required for AI analysis and generation.', 503);
  }
  if (!cachedClient || cachedApiKey !== env.GEMINI_API_KEY) {
    cachedClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    cachedApiKey = env.GEMINI_API_KEY;
  }
  return cachedClient;
}

function getThinkingConfigForModel(model) {
  const name = String(model || '').toLowerCase();
  if (name.includes('flash-lite')) return undefined;
  if (name.includes('3.6-flash') || name.includes('3-flash')) {
    return { thinkingLevel: 'MINIMAL' };
  }
  if (name.includes('3.5-flash') || name.includes('2.5-flash')) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

function getCandidateModels() {
  return [...new Set([
    env.GEMINI_MODEL,
    env.GEMINI_FALLBACK_MODEL,
    env.GEMINI_SECONDARY_FALLBACK_MODEL,
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash'
  ].filter(Boolean))];
}

async function callModelOnce(client, model, prompt, useThinkingConfig = true, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const thinkingConfig = useThinkingConfig ? getThinkingConfigForModel(model) : undefined;
  const config = {
    responseMimeType: 'application/json',
    temperature: 0.2,
    abortSignal: controller.signal,
    ...(thinkingConfig ? { thinkingConfig } : {})
  };

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      const timeoutError = new Error(`Model ${model} timed out after ${timeoutMs} ms`);
      timeoutError.isTimeout = true;
      reject(timeoutError);
    }, timeoutMs);
  });

  try {
    const response = await Promise.race([
      client.models.generateContent({ model, contents: prompt, config }),
      timeoutPromise
    ]);
    if (typeof response.text !== 'string' || !response.text.trim()) {
      throw new AppError('The AI service returned an empty response. Please try again.', 502);
    }
    return response.text;
  } finally {
    clearTimeout(timer);
  }
}

async function generateJsonFromGemini(prompt) {
  const client = getGeminiClient();
  const models = getCandidateModels();
  const startedAt = Date.now();
  let lastError;
  const fastRetryModels = [];

  for (let index = 0; index < models.length; index += 1) {
    const remainingBudget = TOTAL_BUDGET_MS - (Date.now() - startedAt);
    if (remainingBudget <= 2000) break;

    const model = models[index];
    const attemptTimeout = Math.min(REQUEST_TIMEOUT_MS, remainingBudget);
    try {
      const text = await callModelOnce(client, model, prompt, true, attemptTimeout);
      if (index > 0) {
        console.info(`[Gemini] Fallback model ${model} returned a response.`);
      }
      return text;
    } catch (error) {
      if (error instanceof AppError) throw error;

      const providerStatus = getProviderStatus(error);
      const providerMessage = getProviderMessage(error);
      const isTimeout = isTimeoutError(error);

      if (providerStatus === 400 && /thinking/i.test(providerMessage)) {
        const retryBudget = TOTAL_BUDGET_MS - (Date.now() - startedAt);
        if (retryBudget > 2000) {
          try {
            return await callModelOnce(client, model, prompt, false, Math.min(REQUEST_TIMEOUT_MS, retryBudget));
          } catch (retryErr) {
            if (retryErr instanceof AppError) throw retryErr;
          }
        }
      }

      lastError = { providerStatus, providerMessage, isTimeout };
      const retryable = !isTimeout && (
        providerStatus === 429 ||
        providerStatus === 503 ||
        providerStatus >= 500 ||
        providerStatus === undefined
      );

      console.warn('[Gemini API issue]', {
        status: providerStatus,
        isTimeout,
        message: providerMessage || error.message,
        model,
        retryable
      });

      if (retryable) fastRetryModels.push(model);
    }
  }

  // Only retry fast transient HTTP errors; never burn extra budget re-running timed-out models.
  for (const model of fastRetryModels) {
    const remainingBudget = TOTAL_BUDGET_MS - (Date.now() - startedAt);
    if (remainingBudget <= 3000) break;

    await delay(400);
    try {
      const text = await callModelOnce(client, model, prompt, true, Math.min(REQUEST_TIMEOUT_MS, remainingBudget - 400));
      console.info(`[Gemini] ${model} succeeded on retry pass.`);
      return text;
    } catch (error) {
      if (error instanceof AppError) throw error;
      lastError = {
        providerStatus: getProviderStatus(error),
        providerMessage: getProviderMessage(error),
        isTimeout: isTimeoutError(error)
      };
    }
  }

  const { providerStatus, isTimeout } = lastError || {};
  if (providerStatus === 401 || providerStatus === 403) {
    throw new AppError('The AI service rejected its credentials. Check GEMINI_API_KEY in backend/.env and restart the backend.', 503);
  }
  if (isTimeout) {
    throw new AppError('The AI service took too long to respond. Please try again.', 504);
  }
  if (providerStatus === 429) {
    throw new AppError('The AI service is busy or its quota is exhausted on the configured models. Wait a moment and try again.', 503);
  }
  if (providerStatus >= 500) {
    throw new AppError('The AI service is temporarily unavailable on the configured models. Please try again shortly.', 503);
  }
  if (providerStatus >= 400) {
    throw new AppError(`The AI service rejected the request (HTTP ${providerStatus}). Check GEMINI_MODEL and the backend configuration.`, 502);
  }
  throw new AppError('Could not get a response from the AI service. Check the backend logs and try again.', 502);
}

module.exports = {
  generateJsonFromGemini,
  getThinkingConfigForModel,
  getCandidateModels,
  isTimeoutError
};
