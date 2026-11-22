// Extracted from ./trackTraceScraper.ts
import { logger } from "./logger";
import type { ParcelsAppShipment } from "./parcelsAppClient";
import { parseDate } from "./trackTraceDate";
import type { Page } from "puppeteer-core";

export interface TrackTraceResult {
  success: boolean;
  shipment: ParcelsAppShipment | null;
  blocked: boolean;
  rawResponse?: unknown;
  error?: string;
}

export async function scrapeTrackTraceStep3(page: Page, containerNumber: string) {
  // ── Step 3: read everything via page.evaluate() ────────────────────────────
  // evaluate() runs JS inside the page context and returns plain JS values.
  // It does NOT hold a frame reference — safe across any internal navigation.
  const finalUrl: string = page.url();

  const debugBodyText: string = await page
    .evaluate(() => document.body?.innerText?.slice(0, 4000) ?? "")
    .catch(() => "");

  const debugHtml: string = await page
    .evaluate(() => document.documentElement?.innerHTML?.slice(0, 8000) ?? "")
    .catch(() => "");

  logger.info(`[TrackTrace] url=${finalUrl}`);
  logger.info(`[TrackTrace] ${containerNumber} body[0:400]: ${debugBodyText.slice(0, 400)}`);

  // ── Step 4: extract tracking data from the rendered page ──────────────────
  const extracted = await page
    .evaluate((cn: string) => {
      const bodyText = document.body?.innerText ?? "";

      const rows = Array.from(document.querySelectorAll("tr")).filter((tr) => {
        const text = tr.textContent ?? "";
        return (
          text.includes(cn) ||
          /transit|departed|arrived|discharged|loaded|delivered|customs|gate|on board|at sea|vessel|port/i.test(text)
        );
      });

      let bestEta: string | null = null;
      let bestStatus: string | null = null;
      let bestLocation: string | null = null;
      const events: Array<{ date: string; status: string; location: string }> = [];

      for (const row of rows.slice(0, 30)) {
        const cells = Array.from(row.querySelectorAll("td, th")).map((td) => td.textContent?.trim() ?? "");
        if (cells.length < 2) continue;

        for (const cell of cells) {
          if (
            !bestEta &&
            (/\d{1,2}[-/\s][A-Za-z]{3}[-/\s]\d{4}/.test(cell) ||
              /\d{4}-\d{2}-\d{2}/.test(cell) ||
              /[A-Za-z]{3}\s+\d{1,2}[,\s]+\d{4}/.test(cell) ||
              /\d{2}\/\d{2}\/\d{4}/.test(cell))
          ) {
            bestEta = cell;
          }
          if (
            !bestStatus &&
            /transit|departed|arrived|discharged|loaded|delivered|customs|gate out|on board|at sea/i.test(cell)
          ) {
            bestStatus = cell;
          }
        }
        const meaningful = cells.filter((c) => c.length > 2 && c !== cn && !/^\d+$/.test(c));
        if (meaningful.length > 0 && !bestLocation) {
          bestLocation = meaningful[meaningful.length - 1];
        }
      }

      // Labelled ETA fields
      if (!bestEta) {
        document.querySelectorAll("td, th, span, div, label, b, strong").forEach((el) => {
          if (!bestEta && /^eta[:\s]*$/i.test(el.textContent?.trim() ?? "")) {
            const next =
              el.nextElementSibling?.textContent?.trim() ??
              el.parentElement?.nextElementSibling?.textContent?.trim() ??
              "";
            if (next && next !== "-" && next !== "—") bestEta = next;
          }
        });
      }

      // Full-body text scan
      if (!bestEta) {
        const etaMatch = bodyText.match(
          /ETA[:\s]*([A-Za-z]{3}[\s\-/]\d{1,2}[\s\-/,\s]*\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s\-/][A-Za-z]{3}[\s\-/]\d{4}|\d{2}\/\d{2}\/\d{4})/i
        );
        if (etaMatch) bestEta = etaMatch[1];
      }
      if (!bestStatus) {
        const sm = bodyText.match(
          /(In Transit|Departed|Arrived|Discharged|Loaded|Delivered|Customs|Gate Out|On Board|At Sea)/i
        );
        if (sm) bestStatus = sm[1];
      }
      if (!bestLocation) {
        const lm = bodyText.match(/(?:POD|Port of Discharge|Location)[:\s]+([A-Z][A-Za-z\s,]+?)(?:\n|$)/i);
        if (lm) bestLocation = lm[1].trim();
      }

      return { bestEta, bestStatus, bestLocation, events, pageTitle: document.title };
    }, containerNumber)
    .catch(() => ({
      bestEta: null,
      bestStatus: null,
      bestLocation: null,
      events: [],
      pageTitle: "",
    }));

  logger.info(
    `[TrackTrace] ${containerNumber}: status="${extracted.bestStatus ?? "none"}" ` +
      `eta="${extracted.bestEta ?? "none"}" location="${extracted.bestLocation ?? "none"}"`
  );

  if (!extracted.bestStatus && !extracted.bestEta && !extracted.bestLocation) {
    const isBlocked = /captcha|robot|blocked|403|access denied|verify you are human|datadome/i.test(debugBodyText);
    return {
      done: true as const,
      value: {
        success: false,
        shipment: null,
        blocked: isBlocked,
        error: isBlocked ? "track-trace: bot detection triggered" : "track-trace: no tracking data found on page",
        rawResponse: {
          debugBodyText: debugBodyText.slice(0, 2000),
          debugHtml: debugHtml.slice(0, 3000),
          finalUrl,
          inputFound: true,
          resultsFound: false,
        },
      } satisfies Awaited<Promise<TrackTraceResult>>,
    };
  }

  const eta = parseDate(extracted.bestEta);
  const status = extracted.bestStatus ?? null;
  const location = extracted.bestLocation ?? null;

  const shipment: ParcelsAppShipment = {
    trackingId: containerNumber,
    done: true,
    attributes: {
      ...(status ? { status } : {}),
      ...(location ? { location } : {}),
      ...(eta ? { estimatedArrival: eta } : {}),
    },
    states:
      extracted.events.length > 0
        ? extracted.events
        : status
          ? [{ date: new Date().toISOString().slice(0, 10), status, location: location ?? "" }]
          : [],
  };
  return { done: false as const, finalUrl, debugBodyText, extracted, shipment };
}
