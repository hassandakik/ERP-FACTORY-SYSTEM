import {
  describeScrapeFailure,
  summarizePageEvents,
  resolvePageEta,
  buildApiResult,
  summarizeLatestEvents,
  selectTrackingPayload,
} from "./maerskTrackingResults";
/**
 * maerskDirectScraper.ts — Puppeteer-based Maersk tracking.
 *
 * Navigates to https://www.maersk.com/tracking/{container} with a stealth
 * headless browser, then intercepts the JSON API responses that Maersk's own
 * React app makes internally. Because the requests come from a real browser
 * session the Akamai/DataDome bot challenge is bypassed.
 *
 * Works for all Maersk-group prefixes: MAEU, MSKU, MRKU, MRSU,
 *   HASU, HJSC, HJCU, SUDU, SAFM (Hamburg Süd) etc.
 *
 * Memory strategy:
 *   - ONE shared Chrome process is kept alive across all scrape calls.
 *     Each scrape opens a new tab, uses it, then closes just the tab.
 *     This keeps memory at a flat ~300 MB instead of spiking per container.
 *   - A simple async mutex ensures only ONE scrape runs at a time, preventing
 *     concurrent Chrome tabs from stacking up.
 *   - If the shared browser crashes/disconnects it is automatically replaced
 *     on the next scrape call.
 *
 * Never throws — always returns a typed result.
 */

import type { HTTPResponse, Page } from "puppeteer";

import { logger } from "./logger";
import type { CarrierTrackResult } from "./trackingProviders/types";
import { getSharedBrowser, scheduleBrowserIdleShutdown } from "./maerskDirectBrowser";
import { deepScanForEta, extractFromJson } from "./maerskDirectParsing";
import { acquireMaerskScraperSlot } from "./acquireMaerskScraperSlot";
import { readMaerskEtaFromDom } from "./readMaerskEtaFromDom";
import { voidAsync } from "@shared/voidAsync";

export { isMaerskDirectScraperAvailable } from "./maerskDirectBrowser";
export { deepScanForEta, extractFromJson, formatEtaDate } from "./maerskDirectParsing";

const SCRAPER_TIMEOUT_MS = 90_000;
const NAV_TIMEOUT_MS = 30_000;
const API_WAIT_MS = 20_000;

/** Logs and keeps every Maersk JSON response the page receives (for ETA extraction and diagnosis). */
async function captureMaerskJson(
  response: HTTPResponse,
  containerNumber: string,
  capturedPayloads: Array<{ url: string; data: unknown }>
) {
  try {
    const url: string = response.url();
    if (!/maersk\.com/i.test(url) || /\.(png|jpg|gif|svg|woff|woff2|ttf|ico|css|js)(\?|$)/i.test(url)) return;

    const status: number = response.status();
    const ct: string = response.headers()?.["content-type"] ?? "";
    if (!ct.includes("json")) return;

    const json = await response.json().catch(() => null);
    if (!json || typeof json !== "object") return;

    const topKeys =
      typeof json === "object" && !Array.isArray(json)
        ? Object.keys(json as object)
            .slice(0, 10)
            .join(",")
        : "[array]";
    const etaScan = deepScanForEta(json);
    logger.info(
      `[MaerskDirect] ${containerNumber} JSON captured: ${url.slice(0, 110)}` +
        ` status=${status} keys=[${topKeys}]` +
        (etaScan ? ` ETA_FOUND: path=${etaScan.path} val=${etaScan.value}` : "")
    );
    capturedPayloads.push({ url, data: json });
  } catch {
    /* ignore */
  }
}

export async function scrapeMaerskDirect(containerNumber: string): Promise<CarrierTrackResult> {
  const maerskScraperSlot = await acquireMaerskScraperSlot(containerNumber);
  if (maerskScraperSlot.done) return maerskScraperSlot.value;
  const { release } = maerskScraperSlot;

  let page: Page | null = null;
  const hardStop = setTimeout(() => {
    logger.warn(`[MaerskDirect] ${containerNumber}: hard timeout — closing page`);
    try {
      void page?.close();
    } catch {
      /* ignore */
    }
  }, SCRAPER_TIMEOUT_MS);
  hardStop.unref?.();

  try {
    // ── Get/reuse shared browser (Option A: shared instance) ─────────────────
    const browser = await getSharedBrowser();
    page = await browser.newPage();

    await page.setViewport({ width: 1280, height: 800 });
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    );

    // ── Intercept ALL JSON responses from maersk.com domains ─────────────────
    // No isTracking filter — we capture everything and let extractFromJson
    // decide if it contains useful data.  Logging every URL + top-level keys
    // lets us diagnose what Maersk's SPA is actually calling.
    const capturedPayloads: Array<{ url: string; data: unknown }> = [];

    page.on(
      "response",
      voidAsync((response: HTTPResponse) => captureMaerskJson(response, containerNumber, capturedPayloads))
    );

    // ── Step 1: Warm up session on Maersk homepage ────────────────────────────
    // Visiting the homepage first establishes Akamai/bot-protection cookies so
    // subsequent requests to the tracking page are treated as legitimate.
    logger.info(`[MaerskDirect] ${containerNumber}: warming up session on maersk.com…`);
    try {
      await page.goto("https://www.maersk.com", {
        waitUntil: "domcontentloaded",
        timeout: 15_000,
      });
    } catch {
      logger.info(`[MaerskDirect] ${containerNumber}: homepage warmup timed out — continuing`);
    }
    // Give Akamai cookies a moment to settle before hitting the tracking page.
    await new Promise((r) => setTimeout(r, 2_500));

    // ── Step 2: Navigate to Maersk's public tracking page ────────────────────
    // Use domcontentloaded — Maersk's SPA has continuous background polling
    // which means networkidle2 NEVER fires and always times out.
    const trackUrl = `https://www.maersk.com/tracking/${encodeURIComponent(containerNumber)}`;
    logger.info(`[MaerskDirect] ${containerNumber}: navigating to ${trackUrl}`);
    try {
      await page.goto(trackUrl, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
    } catch {
      logger.info(`[MaerskDirect] ${containerNumber}: domcontentloaded timed out — continuing`);
    }

    // ── Wait for API responses to arrive ─────────────────────────────────────
    logger.info(`[MaerskDirect] ${containerNumber}: waiting up to ${API_WAIT_MS / 1000}s for Maersk API data…`);
    const pollStart = Date.now();
    while (Date.now() - pollStart < API_WAIT_MS) {
      const useful = capturedPayloads.find((p) => {
        const { events, eta } = extractFromJson(p.data);
        return events.length > 0 || !!eta || !!deepScanForEta(p.data);
      });
      if (useful) break;
      await new Promise((r) => setTimeout(r, 1_000));
    }

    const finalUrl: string = page.url();
    logger.info(`[MaerskDirect] ${containerNumber}: final URL: ${finalUrl}`);
    logger.info(`[MaerskDirect] ${containerNumber}: captured ${capturedPayloads.length} JSON response(s) total`);

    // ── Parse captured API responses ──────────────────────────────────────────
    const best = selectTrackingPayload(capturedPayloads, containerNumber);
    if (best) {
      const { latest, latestActual, status } = summarizeLatestEvents(best);
      const logCapturedShipment = () => {
        logger.info(
          `[MaerskDirect] ${containerNumber}: success from ${best.url.slice(0, 80)} — ` +
            `status=${status ?? "?"} events=${best.events.length} eta=${best.eta ?? "none"} score=${best.score}` +
            (best.deepPath ? ` (deep-scan path=${best.deepPath})` : "")
        );
      };
      logCapturedShipment();
      return buildApiResult(containerNumber, best, status, latestActual, latest);
    }

    // ── Fallback A: __NEXT_DATA__ embedded in page ────────────────────────────
    // Maersk uses Next.js; the server-side render may embed tracking data in
    // the <script id="__NEXT_DATA__"> tag even when XHR capture missed it.
    const nextDataRaw: unknown = await page
      .evaluate(() => {
        const el = document.getElementById("__NEXT_DATA__");
        if (!el) return null;
        try {
          return JSON.parse(el.textContent ?? "");
        } catch {
          return null;
        }
      })
      .catch(() => null);

    if (nextDataRaw && typeof nextDataRaw === "object") {
      const { events, eta: ndEta, latestStatus: ndStatus } = extractFromJson(nextDataRaw, containerNumber);
      const { deepEta, eta } = resolvePageEta(ndEta, nextDataRaw);
      if (events.length > 0 || eta) {
        logEmbeddedShipment();
        const { latest, latestActual } = summarizePageEvents(events);
        function buildPageResult() {
          return {
            success: true,
            provider: "maersk_scraper",
            carrier: "MAERSK",
            containerNumber,
            latestStatus: ndStatus ?? latestActual?.status ?? latest?.status ?? null,
            latestLocation: latestActual?.location ?? latest?.location ?? null,
            latestEventDate: latestActual?.date ?? latest?.date ?? null,
            latestDescription: latestActual?.description ?? latest?.description ?? null,
            eta,
            events,
            raw: { source: "__NEXT_DATA__" },
          };
        }

        return buildPageResult();

        function logEmbeddedShipment() {
          logger.info(
            `[MaerskDirect] ${containerNumber}: __NEXT_DATA__ hit — ` +
              `events=${events.length} eta=${eta ?? "none"}` +
              (deepEta ? ` (deep-scan path=${deepEta.path})` : "")
          );
        }
      }
      logger.info(`[MaerskDirect] ${containerNumber}: __NEXT_DATA__ present but no useful data`);
    } else {
      logger.info(`[MaerskDirect] ${containerNumber}: no __NEXT_DATA__ found`);
    }

    return await readMaerskEtaFromDom(page, containerNumber);
  } catch (err: unknown) {
    return describeScrapeFailure(err, containerNumber);
  } finally {
    clearTimeout(hardStop);
    // Close just the tab, not the whole browser
    try {
      await page?.close();
    } catch {
      /* ignore */
    }
    release?.();
    scheduleBrowserIdleShutdown();
    logger.info(`[MaerskDirect] ${containerNumber}: Puppeteer slot released`);
  }
}
