const puppeteer = require('puppeteer');
const fs = require('node:fs');
const path = require('node:path');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');
const { renderResumeHtml } = require('./pdfTemplateService');

const PDF_TIMEOUT_MS = 60000;

function getLaunchArgs(platform = process.platform) {
  return [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    ...(platform !== 'win32' ? ['--no-zygote'] : []),
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-default-apps',
    '--disable-sync',
    '--mute-audio',
    '--no-first-run'
  ];
}

function findCachedChrome(cacheRoot) {
  const chromeDir = path.join(cacheRoot, 'chrome');
  if (!fs.existsSync(chromeDir)) return undefined;
  const entries = fs.readdirSync(chromeDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  for (const entry of entries) {
    const candidates = process.platform === 'win32'
      ? [path.join(chromeDir, entry.name, 'chrome-win64', 'chrome.exe')]
      : process.platform === 'darwin'
        ? [path.join(chromeDir, entry.name, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing')]
        : [path.join(chromeDir, entry.name, 'chrome-linux64', 'chrome')];
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (found) return found;
  }
  return undefined;
}

function findBrowserExecutable() {
  if (env.PUPPETEER_EXECUTABLE_PATH) {
    if (!fs.existsSync(env.PUPPETEER_EXECUTABLE_PATH)) {
      throw new AppError('PUPPETEER_EXECUTABLE_PATH points to a browser that does not exist. Update backend/.env and restart the backend.', 503);
    }
    return env.PUPPETEER_EXECUTABLE_PATH;
  }

  const bundledPath = puppeteer.executablePath();
  if (fs.existsSync(bundledPath)) return bundledPath;

  const localCacheChrome = findCachedChrome(path.resolve(__dirname, '..', '..', '.cache', 'puppeteer'));
  if (localCacheChrome) return localCacheChrome;

  const candidates = process.platform === 'win32'
    ? [
      path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];

  return candidates.find((candidate) => candidate && fs.existsSync(candidate));
}

async function closeBrowserSafely(browser) {
  if (!browser) return;
  try {
    await Promise.race([
      browser.close(),
      new Promise((resolve) => setTimeout(resolve, 3000))
    ]);
  } catch (error) {
    console.warn('[PDF browser cleanup error]', error.message);
  } finally {
    const proc = browser.process?.();
    if (proc && !proc.killed) {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore if the process has already exited.
      }
    }
  }
}

async function generateResumePdf(resume, template) {
  const executablePath = findBrowserExecutable();
  if (!executablePath) {
    throw new AppError('No Chrome or Chromium browser was found for PDF export. Install Chrome or set PUPPETEER_EXECUTABLE_PATH in backend/.env, then restart the backend.', 503);
  }

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      executablePath,
      protocolTimeout: PDF_TIMEOUT_MS,
      args: getLaunchArgs()
    });
    const page = await browser.newPage();
    page.setDefaultTimeout(PDF_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(PDF_TIMEOUT_MS);

    // renderResumeHtml produces 100% inline HTML/CSS with no external assets,
    // so domcontentloaded avoids networkidle0 hangs on resource-constrained containers.
    await page.setContent(renderResumeHtml(resume, template), {
      waitUntil: 'domcontentloaded',
      timeout: PDF_TIMEOUT_MS
    });
    await page.emulateMediaType('print');
    // Await before finally closes Chrome; returning the promise directly lets
    // the finally block terminate the browser while PDF generation is pending.
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      timeout: PDF_TIMEOUT_MS
    });
    // Puppeteer returns Uint8Array. Express serializes a Uint8Array as JSON,
    // which yields a 200 response that Chrome cannot open as a PDF.
    return Buffer.from(pdf);
  } catch (error) {
    console.error('[PDF generation error]', { message: error.message, executablePath });
    throw new AppError('PDF creation failed while starting the browser or rendering the resume. Check the backend console for details.', 502);
  } finally {
    await closeBrowserSafely(browser);
  }
}

module.exports = { generateResumePdf, findBrowserExecutable, getLaunchArgs };
