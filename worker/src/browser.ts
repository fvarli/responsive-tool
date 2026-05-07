// Singleton Playwright browser. Launched lazily on first job arrival so
// /health works before Chromium is up. Per-job context creation lives in
// capture.ts. SIGTERM handling lives in index.ts and calls closeBrowser()
// after the queue drains.

import { chromium, type Browser, type BrowserContext } from "playwright";

let browserPromise: Promise<Browser> | null = null;

async function launchBrowser(): Promise<Browser> {
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--disable-blink-features=AutomationControlled",
    ],
  });
  browser.on("disconnected", () => {
    if (browserPromise) {
      browserPromise = null;
    }
  });
  return browser;
}

export async function getBrowser(): Promise<Browser> {
  if (browserPromise === null) {
    browserPromise = launchBrowser();
  }
  return browserPromise;
}

export async function newContext(options: {
  viewport: { width: number; height: number };
  deviceScaleFactor?: number;
}): Promise<BrowserContext> {
  const browser = await getBrowser();
  return browser.newContext({
    viewport: options.viewport,
    deviceScaleFactor: options.deviceScaleFactor ?? 1,
    bypassCSP: false,
    javaScriptEnabled: true,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 ResponsiveTool/3B",
  });
}

export async function closeBrowser(): Promise<void> {
  if (browserPromise === null) return;
  try {
    const browser = await browserPromise;
    await browser.close();
  } catch {
    // Best-effort during shutdown.
  } finally {
    browserPromise = null;
  }
}

export function isBrowserAlive(): boolean {
  return browserPromise !== null;
}
