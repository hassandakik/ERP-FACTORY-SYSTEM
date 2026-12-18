import { db } from "../../db";
import { logger } from "../../lib/logger";
import { containers } from "../../../shared/schema";
import { eq } from "drizzle-orm";
import { deriveLastStatus, deriveLastLocation, deriveLastEventDate } from "../../lib/parcelsAppClient";
import { scrapeTracking, isScraperAvailable } from "../../lib/parcelsAppScraper";
import * as seventeenTrack from "../../lib/trackingProviders/seventeenTrackProvider";
import { logAndConfirmEta, logEtaResolution, resolveEtaFromProvider, resolveEtaFromShipment } from "./eta";
import { trackViaParcelsAppApi } from "./parcels-app-api";
import { saveDirectEvents, saveParcelsAppEvents, saveTrackingCheck } from "./persistence";
import { check17trackQuota } from "./quotas";
import { ep } from "./validation-progress";
import { trackViaHttpScraper } from "./trackViaHttpScraper";
import { trackViaMaerskProviders } from "./trackViaMaerskProviders";
import { trackViaCmaProviders } from "./trackViaCmaProviders";
import { trackViaCmaCgmApiFallback } from "./parcels-app-helpers";

export async function trackViaParcelsApp(
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  fallbackReason: string | null,
  now: Date,
  currentEta: string | null,
  lastCheckedAt: Date | null,
  destinationCountry?: string
): Promise<{
  success: boolean;
  lastStatus: string | null;
  lastLocation: string | null;
  lastDescription: string | null;
  lastCheckedAt: Date;
  error: string | null;
}> {
  const trackViaHttpScraperResult = await trackViaHttpScraper({
    containerId,
    containerNumber,
    detectedCarrier,
    fallbackReason,
    now,
    currentEta,
    lastCheckedAt,
  });
  if (trackViaHttpScraperResult.done) return trackViaHttpScraperResult.value;
  const { MAERSK_PREFIXES } = trackViaHttpScraperResult;
  const trackViaMaerskProvidersResult = await trackViaMaerskProviders(
    { MAERSK_PREFIXES },
    { containerId, containerNumber, detectedCarrier, fallbackReason, now, currentEta }
  );
  if (trackViaMaerskProvidersResult.done) return trackViaMaerskProvidersResult.value;
  const cmaCgmApiFallbackResult = await trackViaCmaCgmApiFallback({
    containerId,
    containerNumber,
    detectedCarrier,
    fallbackReason,
    now,
    currentEta,
  });
  if (cmaCgmApiFallbackResult.done) return cmaCgmApiFallbackResult.value;
  const trackViaCmaProvidersResult = await trackViaCmaProviders(
    containerId,
    containerNumber,
    detectedCarrier,
    fallbackReason,
    now,
    currentEta,
    destinationCountry
  );
  if (trackViaCmaProvidersResult.done) return trackViaCmaProvidersResult.value;
  const scrapersAndSeventeenTrackResult = await trackViaScrapersAndSeventeenTrack(
    containerId,
    containerNumber,
    detectedCarrier,
    fallbackReason,
    now,
    currentEta
  );
  if (scrapersAndSeventeenTrackResult.done) return scrapersAndSeventeenTrackResult.value;

  // ── Final: ParcelsApp API ─────────────────────────────────────────────────────
  return await trackViaParcelsAppApi(
    containerId,
    containerNumber,
    detectedCarrier,
    fallbackReason,
    now,
    currentEta,
    destinationCountry
  );
}

async function trackViaScrapersAndSeventeenTrack(
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  fallbackReason: string | null,
  now: Date,
  currentEta: string | null
) {
  // ── Attempt 2: Puppeteer stealth scraper (ParcelsApp, no API key, no quota cost) ──
  if (isScraperAvailable()) {
    ep(containerId, "Puppeteer scraper", "running");
    logger.info(`[ContainerTracking] ${containerNumber}: trying ParcelsApp web scraper...`);
    const scraped = await scrapeTracking(containerNumber);

    const saveProviderCheck = () =>
      saveTrackingCheck(
        containerId,
        "parcelsapp_scraper",
        scraped.success ? "success" : scraped.blocked ? "blocked" : "error",
        scraped.error ?? null,
        scraped.rawResponse ?? null
      );
    await saveProviderCheck();

    if (scraped.success && scraped.shipment) {
      const shipment = scraped.shipment;
      const lastStatus = deriveLastStatus(shipment);
      const lastLocation = deriveLastLocation(shipment);
      const lastEventDate = deriveLastEventDate(shipment);
      const lastDescription = shipment.states?.[0]?.description ?? null;
      const { eta: finalEta, source: etaSrc } = resolveEtaFromShipment(shipment, currentEta);

      await saveParcelsAppEvents(containerId, shipment);

      const updateSet: Record<string, unknown> = {
        trackingLastCheckedAt: now,
        trackingLastStatus: lastStatus,
        trackingLastEventDate: lastEventDate,
        trackingLastDescription: lastDescription,
        trackingError: null,
        trackingChangedAt: now,
        trackingProvider: "parcelsapp_scraper",
        trackingDetectedCarrier: detectedCarrier,
        trackingFallbackUsed: !!fallbackReason,
        trackingFallbackReason: fallbackReason,
      };
      applyEtaSource(finalEta, updateSet, etaSrc);
      await db.update(containers).set(updateSet).where(eq(containers.id, containerId));
      await confirmFallbackEta(containerId, containerNumber, currentEta, finalEta, etaSrc);

      recordBrowserAttempt(containerId, lastStatus, containerNumber);
      return {
        done: true as const,
        value: { success: true, lastStatus, lastLocation, lastDescription, lastCheckedAt: now, error: null },
      };
    }

    ep(containerId, "Puppeteer scraper", scraped.blocked ? "blocked" : "fail", scraped.error ?? "no data");
    if (scraped.blocked) {
      logger.warn(`[ContainerTracking] ${containerNumber}: scraper blocked by reCaptcha — trying 17track...`);
    } else {
      logger.warn(`[ContainerTracking] ${containerNumber}: scraper failed (${scraped.error}) — trying 17track...`);
    }
  }

  return trySeventeenTrack({ containerId, containerNumber, detectedCarrier, fallbackReason, now, currentEta });
}

function confirmDirectEta(
  containerId: number,
  containerNumber: string,
  currentEta: string | null,
  finalEta: string | null,
  etaSrc: "manual" | "api" | null
) {
  return logAndConfirmEta(
    containerId,
    containerNumber,
    currentEta,
    finalEta,
    etaSrc,
    "17track",
    !finalEta ? "17track returned no ETA and no events with dates" : undefined
  );
}

function confirmFallbackEta(
  containerId: number,
  containerNumber: string,
  currentEta: string | null,
  finalEta: string | null,
  etaSrc: "manual" | "api" | null
) {
  return logAndConfirmEta(
    containerId,
    containerNumber,
    currentEta,
    finalEta,
    etaSrc,
    "parcelsapp_scraper",
    !finalEta ? "no ETA derived from shipment states" : undefined
  );
}

function recordBrowserAttempt(containerId: number, lastStatus: string | null, containerNumber: string) {
  ep(containerId, "Puppeteer scraper", "success", lastStatus ?? "got data");
  logger.info(`[ContainerTracking] ${containerNumber} → parcelsapp_scraper: status=${lastStatus ?? "?"}`);
}

function applyEta(finalEta: string | null, updateSet: Record<string, unknown>, etaSrc: "manual" | "api" | null) {
  if (finalEta) {
    updateSet.eta = finalEta;
    updateSet.etaSource = etaSrc;
  }
}

function applyEtaSource(finalEta: string | null, updateSet: Record<string, unknown>, etaSrc: "manual" | "api" | null) {
  if (finalEta) {
    updateSet.eta = finalEta;
    updateSet.etaSource = etaSrc;
  }
}

async function trySeventeenTrack(context: {
  containerId: number; containerNumber: string; detectedCarrier: string | null; fallbackReason: string | null;
  now: Date; currentEta: string | null;
}) {
  const { containerId, containerNumber, detectedCarrier, fallbackReason, now, currentEta } = context;
  // ── Attempt 2: 17track API ────────────────────────────────────────────────────
  if (seventeenTrack.isConfigured()) {
    const quotaOk17 = await check17trackQuota();
    if (!quotaOk17) {
      ep(containerId, "17track API", "skip", "quota exhausted this month");
      logger.warn(`[ContainerTracking] ${containerNumber}: 17track quota exhausted — skipping`);
    } else {
      ep(containerId, "17track API", "running");
      logger.info(`[ContainerTracking] ${containerNumber}: trying 17track...`);
      const result17 = await seventeenTrack.track(containerNumber);

      await saveTrackingCheck(
        containerId,
        "17track",
        result17.success ? "success" : result17.noData ? "no_data" : "error",
        result17.error ?? null,
        result17.raw
      );

      if (result17.success) {
        await saveDirectEvents(containerId, result17);

        const { eta: finalEta, source: etaSrc } = resolveEtaFromProvider(
          result17.eta ?? null,
          result17.events,
          currentEta
        );
        logEtaResolution(containerNumber, "17track", currentEta, result17.eta ?? null, finalEta, etaSrc);

        const updateSet: Record<string, unknown> = {
          trackingLastCheckedAt: now,
          trackingLastStatus: result17.latestStatus,
          trackingLastEventDate: result17.latestEventDate,
          trackingLastDescription: result17.latestDescription,
          trackingError: null,
          trackingChangedAt: now,
          trackingProvider: "17track",
          trackingDetectedCarrier: detectedCarrier,
          trackingFallbackUsed: !!fallbackReason,
          trackingFallbackReason: fallbackReason,
        };
        applyEta(finalEta, updateSet, etaSrc);
        await db.update(containers).set(updateSet).where(eq(containers.id, containerId));
        await confirmDirectEta(containerId, containerNumber, currentEta, finalEta, etaSrc);

        ep(containerId, "17track API", "success", result17.latestStatus ?? "got data");
        logger.info(`[ContainerTracking] ${containerNumber} → 17track: status=${result17.latestStatus ?? "?"}`);
        return {
          done: true as const,
          value: {
            success: true,
            lastStatus: result17.latestStatus,
            lastLocation: result17.latestLocation,
            lastDescription: result17.latestDescription,
            lastCheckedAt: now,
            error: null,
          },
        };
      }

      ep(containerId, "17track API", "fail", result17.error ?? "no data");
      logger.warn(
        `[ContainerTracking] ${containerNumber}: 17track failed (${result17.error}) — trying ParcelsApp API...`
      );
    }
  }
  return { done: false as const };
}
