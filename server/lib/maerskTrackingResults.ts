import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "./logger";
import type { TrackingEvent } from "./trackingProviders/types";
import { invalidateSharedBrowser } from "./maerskDirectBrowser";
import { deepScanForEta, extractFromJson } from "./maerskDirectParsing";
import { emptyResult } from "./acquireMaerskScraperSlot";

export function describeScrapeFailure(err: unknown, containerNumber: string) {
  const msg = getErrorMessage(err) ?? String(err);
  logger.error(`[MaerskDirect] ${containerNumber}: unexpected error`, { error: msg });

  // If the browser crashed mid-scrape, clear the shared instance so next
  // call gets a fresh one
  if (/Protocol error|Target closed|Session closed|disconnected/i.test(msg)) {
    invalidateSharedBrowser();
  }

  return emptyResult(containerNumber, `unexpected: ${msg}`);
}

export function summarizePageEvents(events: TrackingEvent[]) {
  const latest = events[0] ?? null;
  const latestActual = events.find((e) => e.date && e.date <= new Date()) ?? latest;
  return { latest, latestActual };
}

export function resolvePageEta(ndEta: string | null, nextDataRaw: object) {
  const deepEta = !ndEta ? deepScanForEta(nextDataRaw) : null;
  const eta = ndEta ?? deepEta?.value ?? null;
  return { deepEta, eta };
}

export function buildApiResult(
  containerNumber: string,
  best: {
    score: number;
    events: TrackingEvent[];
    eta: string | null;
    latestStatus: string | null;
    url: string;
    data: unknown;
    deepPath?: string;
  },
  status: string | null,
  latestActual: TrackingEvent,
  latest: TrackingEvent
) {
  return {
    success: true,
    provider: "maersk_scraper",
    carrier: "MAERSK",
    containerNumber,
    latestStatus: status,
    latestLocation: latestActual?.location ?? latest?.location ?? null,
    latestEventDate: latestActual?.date ?? latest?.date ?? null,
    latestDescription: latestActual?.description ?? latest?.description ?? null,
    eta: best.eta,
    events: best.events,
    raw: best.data,
  };
}

export function summarizeLatestEvents(best: {
  score: number;
  events: TrackingEvent[];
  eta: string | null;
  latestStatus: string | null;
  url: string;
  data: unknown;
  deepPath?: string;
}) {
  const latest = best.events[0] ?? null;
  const latestActual = best.events.find((e) => e.date && e.date <= new Date()) ?? latest;
  const status = best.latestStatus ?? latestActual?.status ?? latest?.status ?? null;
  return { latest, latestActual, status };
}

function resolveApiEta(jsonEta: string | null, payload: { url: string; data: unknown }) {
  const deepEta = !jsonEta ? deepScanForEta(payload.data) : null;
  const eta = jsonEta ?? deepEta?.value ?? null;
  return { deepEta, eta };
}

export function selectTrackingPayload(
  capturedPayloads: Array<{ url: string; data: unknown }>,
  containerNumber: string
) {
  // Maersk's SPA fires several JSON calls per page (schedules, autocomplete,
  // the real tracking payload). Returning on the FIRST payload that has any
  // data risks locking onto a partial response whose ETA is missing or stale,
  // while the authoritative tracking payload arrives a moment later. Instead
  // we score EVERY captured payload and keep the richest/most authoritative
  // one: the structured "synergy" schema wins over ad-hoc shapes, a real ETA
  // beats none, and more events break ties.
  let best: {
    score: number;
    events: TrackingEvent[];
    eta: string | null;
    latestStatus: string | null;
    url: string;
    data: unknown;
    deepPath?: string;
  } | null = null;

  for (const payload of capturedPayloads) {
    const {
      events,
      eta: jsonEta,
      latestStatus: parsedStatus,
      synergy,
    } = extractFromJson(payload.data, containerNumber);

    // Also try the deep recursive scan in case extractFromJson missed a nested ETA key
    const { deepEta, eta } = resolveApiEta(jsonEta, payload);

    if (events.length === 0 && !eta) continue;

    const score = (synergy ? 1_000_000 : 0) + (eta ? 10_000 : 0) + events.length;
    if (!best || score > best.score) {
      best = {
        score,
        events,
        eta,
        latestStatus: parsedStatus,
        url: payload.url,
        data: payload.data,
        deepPath: deepEta?.path,
      };
    }
  }

  return best;
}
