/**
 * trackTraceScraper.ts — track-trace.com Puppeteer scraper.
 *
 * Strategy (zero DOM interaction — guaranteed no "detached frame" errors):
 *   1. Navigate to https://www.track-trace.com/container#<number> using
 *      networkidle2 — the site reads the hash and auto-submits the search.
 *   2. Wait 10 s for AJAX / iframe rendering to complete.
 *   3. Read ALL data via page.evaluate() — returns plain JS values, holds
 *      zero ElementHandle/frame references that can go stale.
 *   4. Parse results from body text and captured JSON responses.
 *
 * Never throws — always returns a typed result.
 */

import type { Browser, HTTPResponse } from "puppeteer";
import { existsSync } from "fs";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "./logger";
import { execSync } from "child_process";
import { createRequire } from "module";
import { scrapeTrackTraceStep1 } from "./scrapeTrackTraceStep1";
import { scrapeTrackTraceStep2 } from "./scrapeTrackTraceStep2";
import { scrapeTrackTraceStep3, type TrackTraceResult } from "./scrapeTrackTraceStep3";
export type { TrackTraceResult } from "./scrapeTrackTraceStep3";

const _require = createRequire(import.meta.url);

function getChromiumPath(): string | null {
  const envPath = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (envPath && existsSync(envPath)) return envPath;
  for (const cmd of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) {
    try {
      const p = execSync(`which ${cmd} 2>/dev/null`, { encoding: "utf8", timeout: 3000 }).trim();
      if (p && existsSync(p)) return p;
    } catch {
      /* not found */
    }
  }
  try {
    const puppeteer = _require("puppeteer");
    const p: string = typeof puppeteer.executablePath === "function" ? puppeteer.executablePath() : "";
    if (p && existsSync(p)) return p;
  } catch {
    /* not installed */
  }
  return null;
}

const SCRAPER_TIMEOUT_MS = 90_000;

export function isTrackTraceScraper(): boolean {
  try {
    _require.resolve("puppeteer-extra");
    _require.resolve("puppeteer-extra-plugin-stealth");
    _require.resolve("puppeteer");
    return !!getChromiumPath();
  } catch {
    return false;
  }
}

export async function scrapeTrackTrace(containerNumber: string): Promise<TrackTraceResult> {
  if (!isTrackTraceScraper()) {
    return { success: false, shipment: null, blocked: false, error: "Puppeteer not available" };
  }

  let browser: Browser | null = null;
  const hardStop = setTimeout(() => {
    try {
      browser?.close();
    } catch {
      /* ignore */
    }
  }, SCRAPER_TIMEOUT_MS);

  try {
    const puppeteerExtra = _require("puppeteer-extra");
    const StealthPlugin = _require("puppeteer-extra-plugin-stealth");
    puppeteerExtra.use(StealthPlugin());

    const chromePath = getChromiumPath();
    browser = (await puppeteerExtra.launch({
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
        "--disable-blink-features=AutomationControlled",
        "--window-size=1280,800",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-breakpad",
        "--disable-client-side-phishing-detection",
        "--disable-default-apps",
        "--disable-hang-monitor",
        "--disable-notifications",
        "--disable-sync",
        "--metrics-recording-only",
        "--password-store=basic",
      ],
    })) as Browser;

    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
    );

    // Capture JSON from ANY domain — track-trace proxies carrier data or embeds
    // cross-origin iframes, so we need to catch responses from all sources.
    let capturedJson: unknown = null;
    const capturedResponses: Array<{ url: string; data: unknown }> = [];
    page.on("response", async (response: HTTPResponse) => {
      try {
        const url: string = response.url();
        // Skip noise: images, fonts, analytics, ads
        if (/\.(png|jpg|gif|svg|woff|woff2|ttf|ico|css)(\?|$)/i.test(url)) return;
        if (
          /google|doubleclick|googletag|facebook|analytics|adnxs|adsystem|flashtalking|ad-score|advertising|adserver|adtech|amazon-adsystem/i.test(
            url
          )
        )
          return;
        const ct: string = response.headers()["content-type"] ?? "";
        if (!ct.includes("json") && !ct.includes("javascript")) return;
        const json = await response.json().catch(() => null);
        if (!json || typeof json !== "object") return;
        capturedResponses.push({ url, data: json });
        // Only capture responses that look like real shipping/tracking data.
        // Require at least TWO of the maritime keywords to avoid ad payloads that
        // incidentally contain a single common word (e.g. "container" in an ad URL).
        const body = JSON.stringify(json);
        const maritimeMatches = (
          body.match(
            /\b(eta|vessel|port|transit|arrived|departed|discharged|loaded|movement|milestone|shipment|tracking|voyage|bill.of.lading|bl.number|booking)\b/gi
          ) ?? []
        ).length;
        // Also reject if it looks like an ad creative payload
        const isAdPayload = /\b(zIndex|jsVPaid|campaign|adChoice|creative|adserver|flashtalking|surveys)\b/i.test(body);
        if (maritimeMatches >= 2 && !isAdPayload && !capturedJson) capturedJson = json;
      } catch {
        /* ignore */
      }
    });

    const step1Result = await scrapeTrackTraceStep1(containerNumber, page, browser);
    const { activeBrowser } = step1Result;
    let newTabUrl: string | null = null;
    const step2Result = await scrapeTrackTraceStep2({ activeBrowser }, page, containerNumber, newTabUrl);
    newTabUrl = step2Result.newTabUrl;

    const step3Result = await scrapeTrackTraceStep3(page, containerNumber);
    if (step3Result.done) return step3Result.value;
    const { finalUrl, debugBodyText, extracted, shipment } = step3Result;

    return {
      success: true,
      shipment,
      blocked: false,
      rawResponse: { extracted, capturedJson, finalUrl, debugBodyText: debugBodyText.slice(0, 1000) },
    };
  } catch (err: unknown) {
    const msg = getErrorMessage(err) ?? String(err);
    logger.error(`[TrackTrace] ${containerNumber}: unexpected error —`, { error: msg });
    return {
      success: false,
      shipment: null,
      blocked: false,
      error: `track-trace: ${msg}`,
      rawResponse: { crashError: msg, stage: "browser_launch_or_navigation" },
    };
  } finally {
    clearTimeout(hardStop);
    try {
      await browser?.close();
    } catch {
      /* ignore */
    }
  }
}
