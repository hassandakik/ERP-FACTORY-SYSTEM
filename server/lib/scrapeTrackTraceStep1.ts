// Extracted from ./trackTraceScraper.ts
import type { Browser } from "puppeteer";
import { logger } from "./logger";
import type { Page } from "puppeteer-core";

export const NAV_TIMEOUT_MS = 30_000;

export async function scrapeTrackTraceStep1(containerNumber: string, page: Page, browser: Browser) {
  // ── Step 1: navigate with hash URL (auto-triggers the search) ─────────────
  // track-trace.com reads window.location.hash on load and runs the search.
  // networkidle2 waits until the AJAX tracking call completes (≤2 open reqs).
  const hashUrl = `https://www.track-trace.com/container#${encodeURIComponent(containerNumber)}`;
  logger.info(`[TrackTrace] Navigating to ${hashUrl}`);
  try {
    await page.goto(hashUrl, { waitUntil: "networkidle2", timeout: NAV_TIMEOUT_MS });
  } catch {
    logger.info(`[TrackTrace] networkidle2 timed out — continuing with what loaded`);
  }

  // ── Step 2: wait for hash-based pre-fill, then submit via evaluate() ────────
  // track-trace.com reads the hash and pre-fills the input but does NOT
  // auto-submit. We wait 4 s for the JS to settle, then click submit entirely
  // inside page.evaluate() — returns a plain boolean, holds zero frame refs.
  logger.info(`[TrackTrace] Waiting 4 s for hash pre-fill…`);
  await new Promise((r) => setTimeout(r, 4_000));

  // Set up new-tab listener BEFORE clicking — "Track direct" opens a popup/tab
  const activeBrowser = browser;
  return { activeBrowser };
}
