// Extracted from ./parcelsAppScraper.ts

import type { Browser } from "puppeteer";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "./logger";
import { createRequire } from "module";

// createRequire lets us use require() from an ESM / "type":"module" context.
export const _require = createRequire(import.meta.url);

// ── Shared browser instance ───────────────────────────────────────────────────
// One Chrome process is reused across scrape bursts, then retired after an
// idle window so Chrome does not remain part of the server's baseline RSS.
// Replaced automatically if it crashes.

let _sharedBrowser: Browser | null = null;
let _stealthRegistered = false;
let _browserIdleTimer: ReturnType<typeof setTimeout> | null = null;

function browserIdleMs(): number {
  const parsed = Number.parseInt(String(process.env.PUPPETEER_BROWSER_IDLE_MS ?? ""), 10);
  return Number.isFinite(parsed) && parsed >= 60_000 ? parsed : 5 * 60 * 1000;
}

function clearBrowserIdleTimer(): void {
  if (_browserIdleTimer) clearTimeout(_browserIdleTimer);
  _browserIdleTimer = null;
}

export function scheduleBrowserIdleShutdown(): void {
  clearBrowserIdleTimer();
  if (!_sharedBrowser) return;
  _browserIdleTimer = setTimeout(() => {
    const browser = _sharedBrowser;
    _sharedBrowser = null;
    _browserIdleTimer = null;
    if (!browser) return;
    void browser.close().catch((error: unknown) => {
      logger.warn("[ParcelsAppScraper] Idle browser shutdown failed", { error: getErrorMessage(error) });
    });
  }, browserIdleMs());
  _browserIdleTimer.unref?.();
}

export async function getSharedBrowser(getChromiumPath: () => string | null) {
  clearBrowserIdleTimer();
  if (_sharedBrowser) {
    try {
      await _sharedBrowser.pages(); // lightweight liveness check
      return _sharedBrowser;
    } catch {
      logger.warn("[ParcelsAppScraper] Shared browser disconnected — relaunching");
      _sharedBrowser = null;
    }
  }

  const puppeteerExtra = _require("puppeteer-extra");
  if (!_stealthRegistered) {
    const StealthPlugin = _require("puppeteer-extra-plugin-stealth");
    puppeteerExtra.use(StealthPlugin());
    _stealthRegistered = true;
  }

  const chromePath = getChromiumPath();
  logger.info("[ParcelsAppScraper] Launching shared Chrome instance…");
  _sharedBrowser = (await puppeteerExtra.launch({
    headless: true,
    ...(chromePath ? { executablePath: chromePath } : {}),
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--disable-accelerated-2d-canvas",
      "--no-first-run",
      "--no-zygote",
      "--renderer-process-limit=1", // cap renderer processes
      "--js-flags=--max-old-space-size=256",
      // Anti-detection
      "--disable-blink-features=AutomationControlled",
      "--window-size=1280,800",
      // Memory reduction
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-breakpad",
      "--disable-client-side-phishing-detection",
      "--disable-component-update",
      "--disable-default-apps",
      "--disable-domain-reliability",
      "--disable-hang-monitor",
      "--disable-infobars",
      "--disable-notifications",
      "--disable-popup-blocking",
      "--disable-print-preview",
      "--disable-renderer-backgrounding",
      "--disable-sync",
      "--disable-features=TranslateUI,BlinkGenPropertyTrees",
      "--metrics-recording-only",
      "--safebrowsing-disable-auto-update",
      "--password-store=basic",
    ],
  })) as Browser;

  const browser = _sharedBrowser;
  browser.on("disconnected", () => {
    // A retired browser can finish disconnecting after a replacement has already
    // launched. Only clear shared state when this event belongs to the browser
    // that is still registered as current.
    if (_sharedBrowser === browser) {
      clearBrowserIdleTimer();
      _sharedBrowser = null;
    }
    logger.warn("[ParcelsAppScraper] Shared browser disconnected (crash or killed)");
  });

  logger.info("[ParcelsAppScraper] Shared Chrome instance ready");
  return browser;
}
