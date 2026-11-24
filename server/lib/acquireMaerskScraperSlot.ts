// Extracted from ./maerskDirectScraper.ts
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "./logger";
import type { CarrierTrackResult } from "./trackingProviders/types";
import { acquirePuppeteerSlot } from "./puppeteerSemaphore";
import { isMaerskDirectScraperAvailable } from "./maerskDirectBrowser";

export const emptyResult = (containerNumber: string, error: string): CarrierTrackResult => ({
  success: false,
  provider: "maersk_scraper",
  carrier: "MAERSK",
  containerNumber,
  latestStatus: null,
  latestLocation: null,
  latestEventDate: null,
  latestDescription: null,
  eta: null,
  events: [],
  raw: null,
  error,
});

export async function acquireMaerskScraperSlot(containerNumber: string) {
  if (!isMaerskDirectScraperAvailable()) {
    return {
      done: true as const,
      value: emptyResult(containerNumber, "Puppeteer not available") satisfies Awaited<Promise<CarrierTrackResult>>,
    };
  }

  // ── Acquire global Puppeteer slot (shared with ParcelsApp scraper) ───────
  // Returns a "no_data" result immediately when the queue is full.
  logger.info(`[MaerskDirect] ${containerNumber}: waiting for Puppeteer slot…`);
  let release: () => void;
  try {
    release = await acquirePuppeteerSlot();
  } catch (err: unknown) {
    if (getErrorMessage(err) === "PUPPETEER_QUEUE_FULL") {
      logger.warn(`[MaerskDirect] ${containerNumber}: Puppeteer queue full — skipping (server busy)`);
      return {
        done: true as const,
        value: emptyResult(containerNumber, "PUPPETEER_QUEUE_FULL") satisfies Awaited<Promise<CarrierTrackResult>>,
      };
    }
    throw err;
  }
  logger.info(`[MaerskDirect] ${containerNumber}: Puppeteer slot acquired`);
  return { done: false as const, release };
}
