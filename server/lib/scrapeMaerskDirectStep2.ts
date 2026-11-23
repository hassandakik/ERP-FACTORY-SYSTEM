// Extracted from ./maerskDirectScraper.ts
import type { Page } from "puppeteer";
import { logger } from "./logger";
import type { CarrierTrackResult, TrackingEvent } from "./trackingProviders/types";
import { formatEtaDate } from "./maerskDirectParsing";
import { emptyResult } from "./scrapeMaerskDirectStep1";

export async function scrapeMaerskDirectStep2(page: Page, containerNumber: string): Promise<CarrierTrackResult> {
  // ── Fallback B: read rendered DOM text ────────────────────────────────────
  const bodyText: string = await page.evaluate(() => document.body?.innerText?.slice(0, 8000) ?? "").catch(() => "");

  logger.info(`[MaerskDirect] ${containerNumber} DOM[0:400]: ${bodyText.slice(0, 400)}`);

  // Detect bot-challenge / error pages before attempting DOM ETA extraction
  const isBlocked = /access denied|captcha|bot.challenge|403.forbidden|challenge.required|DataDome|Akamai/i.test(
    bodyText.slice(0, 1500)
  );
  const isErrorPage = /something went wrong|unexpected error|we.re working to fix/i.test(bodyText.slice(0, 1500));

  if (isBlocked) {
    logger.info(`[MaerskDirect] ${containerNumber}: bot challenge / blocked page detected`);
    return { ...emptyResult(containerNumber, "bot_challenge"), blocked: true };
  }
  if (isErrorPage) {
    logger.info(
      `[MaerskDirect] ${containerNumber}: Maersk error page detected — no tracking data served (bot detection or backend error)`
    );
    return emptyResult(containerNumber, "maersk_error_page");
  }

  // DOM ETA labels — look for any label that explicitly means estimated arrival
  const etaMatch = bodyText.match(
    /(?:ETA|Estimated\s+(?:time\s+of\s+)?[Aa]rrival|Expected\s+[Aa]rrival|Planned\s+[Aa]rrival|Destination\s+[Aa]rrival)[:\s]+([A-Za-z]{3}\.?\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3}\.?\s+\d{4})/i
  );
  const statusMatch = bodyText.match(
    /(In Transit|Departed|Arrived|Discharged|Loaded|Delivered|Customs|Gate Out|On Board|At Sea|Vessel Arrived)/i
  );

  if (etaMatch || statusMatch) {
    const status = statusMatch?.[1] ?? null;
    const etaStr = etaMatch?.[1] ?? null;
    let eta: string | null = null;
    if (etaStr) {
      eta = formatEtaDate(
        etaStr.replace(
          /\bJan\b|\bFeb\b|\bMar\b|\bApr\b|\bMay\b|\bJun\b|\bJul\b|\bAug\b|\bSep\b|\bOct\b|\bNov\b|\bDec\b/i,
          (m) => m.slice(0, 3)
        )
      );
    }
    logger.info(
      `[MaerskDirect] ${containerNumber}: DOM label fallback — status=${status ?? "none"} eta=${eta ?? "none"}`
    );
    const fakeEvents: TrackingEvent[] = status
      ? [{ date: eta ? new Date(eta) : null, status, location: null, description: null }]
      : [];
    return {
      success: true,
      provider: "maersk_scraper",
      carrier: "MAERSK",
      containerNumber,
      latestStatus: status,
      latestLocation: null,
      latestEventDate: null,
      latestDescription: status,
      eta,
      events: fakeEvents,
      raw: { source: "dom_text", bodyText: bodyText.slice(0, 1000) },
    };
  }

  logger.info(`[MaerskDirect] ${containerNumber}: no tracking data found — 0 JSON captured, no ETA in DOM`);
  return emptyResult(containerNumber, "no_tracking_data_found");
}
