import {
  summarizeParcelsEvent,
  logParcelsFailure,
  saveRetryCheck,
  saveParcelsCheck,
  selectCarrierHint,
  logTrack17Success,
  buildTrack17Update,
  saveTrack17Check,
  logScraperFailure,
  logScraperSuccess,
  logCmaFailure,
  logCmaSuccess,
  buildCmaUpdate,
  hasCmaData,
  saveCmaCheck,
  shouldTryCma,
} from "./providerTrackingUpdates";

// Extracted from ./parcels-app.ts to keep that module under the source-size cap.
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { factoryContainers } from "../../../shared/schema";
import { eq } from "drizzle-orm";
import { deriveLastLocation, deriveLastStatus, trackContainer } from "../../lib/parcelsAppClient";
import { isScraperAvailable, scrapeTracking } from "../../lib/parcelsAppScraper";
import * as seventeenTrack from "../../lib/trackingProviders/seventeenTrackProvider";
import * as cmaCgmApiProvider from "../../lib/trackingProviders/cmaCgmApiProvider";
import { resolveEtaFromShipment, saveDirectEvents, saveParcelsAppEvents } from "./persistence";
import { check17trackQuota, ep } from "./progress-quota";
import { trackViaHttpScraperAndMaersk } from "./trackViaHttpScraperAndMaersk";
import { trackViaCmaProviders } from "./trackViaCmaProviders";

export async function trackViaScrapersAndParcelsApi(
  {
    CMA_PREFIXES,
    MAERSK_PREFIXES_FC,
  }: Pick<
    Extract<Awaited<ReturnType<typeof trackViaHttpScraperAndMaersk>>, { done: false }> &
      Extract<Awaited<ReturnType<typeof trackViaCmaProviders>>, { done: false }>,
    "CMA_PREFIXES" | "MAERSK_PREFIXES_FC"
  >,
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  now: Date,
  currentEta: string | null,
  destinationCountry: string,
  manualCarrierHint: string | null
) {
  if (shouldTryCma(CMA_PREFIXES, containerNumber, MAERSK_PREFIXES_FC)) {
    ep(containerId, "CMA CGM API", "running", "checking if container is on a CMA ship");
    logger.info(`[FactoryTracking] ${containerNumber}: trying CMA CGM API (leasing/unknown carrier)...`);
    const cmaFallResult = await cmaCgmApiProvider.track(containerNumber);
    await saveCmaCheck(containerId, cmaFallResult);
    if (hasCmaData(cmaFallResult)) {
      await saveDirectEvents(containerId, cmaFallResult);
      const updateSet = buildCmaUpdate(cmaFallResult, currentEta, now, detectedCarrier);
      await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
      logCmaSuccess(containerId, cmaFallResult, containerNumber);
      return {
        done: true as const,
        value: {
          success: true,
          lastStatus: cmaFallResult.latestStatus,
          lastLocation: cmaFallResult.latestLocation,
          lastDescription: cmaFallResult.latestDescription,
          lastCheckedAt: now,
          error: null,
        },
      };
    }
    logCmaFailure(containerId, cmaFallResult, containerNumber);
  }

  // ── Puppeteer scraper ─────────────────────────────────────────────────────
  if (isScraperAvailable()) {
    ep(containerId, "Puppeteer scraper", "running");
    const scraped = await scrapeTracking(containerNumber);

    if (scraped.success && scraped.shipment) {
      const shipment = scraped.shipment;
      const lastStatus = deriveLastStatus(shipment);
      const lastLocation = deriveLastLocation(shipment);
      const { lastEventDate, lastDescription } = summarizeParcelsEvent(shipment);
      const { eta: finalEta } = resolveEtaFromShipment(shipment, currentEta);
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
      };
      if (finalEta) updateSet.arrivalDate = finalEta;
      await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
      logScraperSuccess(containerId, lastStatus, containerNumber);
      return {
        done: true as const,
        value: { success: true, lastStatus, lastLocation, lastDescription, lastCheckedAt: now, error: null },
      };
    }
    logScraperFailure(containerId, scraped);
  }

  // ── 17track API ───────────────────────────────────────────────────────────
  const direct = await tryFactorySeventeenTrack(containerId, containerNumber, detectedCarrier, now, currentEta);
  if (direct) return direct;

  // ── ParcelsApp API ────────────────────────────────────────────────────────
  if (!process.env.PARCELSAPP_API_KEY) {
    const noProviderError = "No tracking provider configured";
    await db
      .update(factoryContainers)
      .set({ trackingLastCheckedAt: now, trackingError: noProviderError })
      .where(eq(factoryContainers.id, containerId));
    return {
      done: true as const,
      value: {
        success: false,
        lastStatus: null,
        lastLocation: null,
        lastDescription: null,
        lastCheckedAt: now,
        error: noProviderError,
      },
    };
  }

  ep(containerId, "ParcelsApp API", "running");
  const effectiveHintMain = selectCarrierHint(manualCarrierHint, detectedCarrier, containerNumber, destinationCountry);
  const result = await trackParcelsWithRetry(containerId, containerNumber, destinationCountry, effectiveHintMain);

  if (!result.success || !result.shipment) {
    const errMsg = logParcelsFailure(containerId, result, destinationCountry);
    await db
      .update(factoryContainers)
      .set({ trackingLastCheckedAt: now, trackingError: errMsg, trackingProvider: "parcelsapp" })
      .where(eq(factoryContainers.id, containerId));
    return {
      done: true as const,
      value: {
        success: false,
        lastStatus: null,
        lastLocation: null,
        lastDescription: null,
        lastCheckedAt: now,
        error: errMsg,
      },
    };
  }

  const shipment = result.shipment;
  const lastStatus = deriveLastStatus(shipment);
  const lastLocation = deriveLastLocation(shipment);
  const { lastEventDate, lastDescription } = summarizeParcelsEvent(shipment);
  const { eta: finalEta } = resolveEtaFromShipment(shipment, currentEta);
  await saveParcelsAppEvents(containerId, shipment);
  return { done: false as const, finalEta, lastDescription, lastEventDate, lastLocation, lastStatus };
}

async function tryFactorySeventeenTrack(
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  now: Date,
  currentEta: string | null
) {
  if (seventeenTrack.isConfigured()) {
    const quotaOk17 = await check17trackQuota();
    if (quotaOk17) {
      ep(containerId, "17track API", "running");
      const result17 = await seventeenTrack.track(containerNumber);
      await saveTrack17Check(containerId, result17);

      if (result17.success) {
        await saveDirectEvents(containerId, result17);
        const updateSet = buildTrack17Update(result17, currentEta, now, detectedCarrier);
        await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
        logTrack17Success(containerId, result17, containerNumber);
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
    } else {
      ep(containerId, "17track API", "skip", "quota exhausted");
    }
  }
  return null;
}

async function trackParcelsWithRetry(
  containerId: number,
  containerNumber: string,
  destinationCountry: string,
  effectiveHintMain: ReturnType<typeof selectCarrierHint>
) {
  let result = await trackContainer(containerNumber, destinationCountry, effectiveHintMain ?? undefined);

  await saveParcelsCheck(containerId, result);

  if (result.timedOut && effectiveHintMain) {
    logger.info(
      `[FactoryTracking] ${containerNumber} ParcelsApp timed out with hint="${effectiveHintMain}" — retrying without hint`
    );
    ep(containerId, "ParcelsApp API (retry no hint)", "running");
    const retryResult = await trackContainer(containerNumber, destinationCountry, undefined);
    await saveRetryCheck(containerId, retryResult);
    if (retryResult.success && retryResult.shipment) {
      result = { ...retryResult, rawResponse: retryResult.rawResponse };
      ep(containerId, "ParcelsApp API (retry no hint)", "success", "got data");
    } else {
      ep(containerId, "ParcelsApp API (retry no hint)", "fail", retryResult.error ?? "no data");
    }
  }
  return result;
}
