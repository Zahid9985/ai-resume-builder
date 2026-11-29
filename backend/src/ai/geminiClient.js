const { GoogleGenAI } = require('@google/genai');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');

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

function getGeminiClient() {
  if (!env.GEMINI_API_KEY) {
    throw new AppError('GEMINI_API_KEY is required for AI analysis and generation.', 503);
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

async function generateJsonFromGemini(prompt) {
  const client = getGeminiClient();
  const models = [...new Set([
    env.GEMINI_MODEL,
    env.GEMINI_FALLBACK_MODEL,
    env.GEMINI_SECONDARY_FALLBACK_MODEL
  ].filter(Boolean))];
  let lastError;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    const attempts = 3;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const response = await client.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json'
          }
        });
        if (typeof response.text !== 'string' || !response.text.trim()) {
          throw new AppError('The AI service returned an empty response. Please try again.', 502);
        }
        if (index > 0 || attempt > 1) {
          console.info(`[Gemini] ${model} returned a response after fallback/retry attempt ${attempt}.`);
        }
        return response.text;
      } catch (error) {
        if (error instanceof AppError) throw error;

        const providerStatus = getProviderStatus(error);
        const providerMessage = getProviderMessage(error);
        lastError = { providerStatus, providerMessage };
        const retryable = providerStatus === 429 || providerStatus === 503 ||
          providerStatus >= 500 || providerStatus === undefined;

        console.warn('[Gemini API issue]', {
          status: providerStatus,
          message: providerMessage || error.message,
          model,
          attempt,
          retryable
        });

        if (retryable && attempt < attempts) {
          await delay(1000 * 2 ** (attempt - 1));
          continue;
        }
        break;
      }
    }
  }

  const { providerStatus } = lastError || {};
  if (providerStatus === 401 || providerStatus === 403) {
    throw new AppError('The AI service rejected its credentials. Check GEMINI_API_KEY in backend/.env and restart the backend.', 503);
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

module.exports = { generateJsonFromGemini };
