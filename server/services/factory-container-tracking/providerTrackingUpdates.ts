import type { ScraperResult } from "../../lib/parcelsAppScraper";
import type { ParcelsAppShipment, ParcelsAppTrackResult } from "../../lib/parcelsAppClientTypes";
import type { CarrierTrackResult } from "../../lib/trackingProviders/types";
import { logger } from "../../lib/logger";
import { deriveLastEventDate } from "../../lib/parcelsAppClient";
import * as cmaCgmApiProvider from "../../lib/trackingProviders/cmaCgmApiProvider";
import { resolveEtaFromProvider, saveTrackingCheck } from "./persistence";
import { ep } from "./progress-quota";

export function summarizeParcelsEvent(shipment: ParcelsAppShipment) {
  const lastEventDate = deriveLastEventDate(shipment);
  const lastDescription = shipment.states?.[0]?.description ?? null;
  return { lastEventDate, lastDescription };
}

export function logParcelsFailure(containerId: number, result: ParcelsAppTrackResult, destinationCountry: string) {
  ep(containerId, "ParcelsApp API", "fail", result.error ?? "no data");
  const errMsg = result.timedOut
    ? `Carrier timed out (dest=${destinationCountry})`
    : (result.error ?? "Tracking failed");
  return errMsg;
}

export function saveRetryCheck(containerId: number, retryResult: ParcelsAppTrackResult) {
  return saveTrackingCheck(
    containerId,
    "parcelsapp_retry_no_hint",
    retryResult.success ? "success" : retryResult.timedOut ? "timeout" : "error",
    retryResult.error ?? null,
    retryResult.rawResponse
  );
}

export function saveParcelsCheck(containerId: number, result: ParcelsAppTrackResult) {
  return saveTrackingCheck(
    containerId,
    "parcelsapp",
    result.success ? "success" : result.timedOut ? "timeout" : "error",
    result.error ?? null,
    result.rawResponse
  );
}

export function selectCarrierHint(
  manualCarrierHint: string | null,
  detectedCarrier: string | null,
  containerNumber: string,
  destinationCountry: string
) {
  const effectiveHintMain =
    manualCarrierHint || (detectedCarrier && detectedCarrier !== "OTHER" ? detectedCarrier : null);
  logger.info(
    `[FactoryTracking] ${containerNumber} ParcelsApp: dest=${destinationCountry} hint=${effectiveHintMain ?? "none"} manualHint=${manualCarrierHint ?? "none"} detected=${detectedCarrier ?? "none"}`
  );
  return effectiveHintMain;
}

export function logTrack17Success(containerId: number, result17: CarrierTrackResult, containerNumber: string) {
  ep(containerId, "17track API", "success", result17.latestStatus ?? "got data");
  logger.info(`[FactoryTracking] ${containerNumber} → 17track: status=${result17.latestStatus ?? "?"}`);
}

export function buildTrack17Update(
  result17: CarrierTrackResult,
  currentEta: string | null,
  now: Date,
  detectedCarrier: string | null
) {
  const { eta: finalEta } = resolveEtaFromProvider(result17.eta ?? null, result17.events, currentEta);
  const updateSet: Record<string, unknown> = {
    trackingLastCheckedAt: now,
    trackingLastStatus: result17.latestStatus,
    trackingLastEventDate: result17.latestEventDate,
    trackingLastDescription: result17.latestDescription,
    trackingError: null,
    trackingChangedAt: now,
    trackingProvider: "17track",
    trackingDetectedCarrier: detectedCarrier,
  };
  if (finalEta) updateSet.arrivalDate = finalEta;
  return updateSet;
}

export function saveTrack17Check(containerId: number, result17: CarrierTrackResult) {
  return saveTrackingCheck(
    containerId,
    "17track",
    result17.success ? "success" : result17.noData ? "no_data" : "error",
    result17.error ?? null,
    result17.raw
  );
}

export function logScraperFailure(containerId: number, scraped: ScraperResult) {
  ep(containerId, "Puppeteer scraper", scraped.blocked ? "blocked" : "fail", scraped.error ?? "no data");
}

export function logScraperSuccess(containerId: number, lastStatus: string | null, containerNumber: string) {
  ep(containerId, "Puppeteer scraper", "success", lastStatus ?? "got data");
  logger.info(`[FactoryTracking] ${containerNumber} → parcelsapp_scraper: status=${lastStatus ?? "?"}`);
}

export function logCmaFailure(containerId: number, cmaFallResult: CarrierTrackResult, containerNumber: string) {
  ep(containerId, "CMA CGM API", cmaFallResult.noData ? "skip" : "fail", cmaFallResult.error ?? "not on CMA ship");
  logger.info(
    `[FactoryTracking] ${containerNumber}: CMA API — not on CMA ship (${cmaFallResult.error ?? "no data"}) — proceeding`
  );
}

export function logCmaSuccess(containerId: number, cmaFallResult: CarrierTrackResult, containerNumber: string) {
  ep(containerId, "CMA CGM API", "success", cmaFallResult.latestStatus ?? "got data");
  logger.info(
    `[FactoryTracking] ${containerNumber} → cma_cgm_api (leasing): status=${cmaFallResult.latestStatus ?? "?"}`
  );
}

export function buildCmaUpdate(
  cmaFallResult: CarrierTrackResult,
  currentEta: string | null,
  now: Date,
  detectedCarrier: string | null
) {
  const { eta: finalEta } = resolveEtaFromProvider(cmaFallResult.eta ?? null, cmaFallResult.events, currentEta);
  const updateSet: Record<string, unknown> = {
    trackingLastCheckedAt: now,
    trackingLastStatus: cmaFallResult.latestStatus,
    trackingLastEventDate: cmaFallResult.latestEventDate,
    trackingLastDescription: cmaFallResult.latestDescription,
    trackingError: null,
    trackingChangedAt: now,
    trackingProvider: "cma_cgm_api",
    trackingDetectedCarrier: detectedCarrier,
  };
  if (finalEta) updateSet.arrivalDate = finalEta;
  return updateSet;
}

export function hasCmaData(cmaFallResult: CarrierTrackResult) {
  return cmaFallResult.success && (cmaFallResult.latestStatus || cmaFallResult.events.length > 0);
}

export function saveCmaCheck(containerId: number, cmaFallResult: CarrierTrackResult) {
  return saveTrackingCheck(
    containerId,
    "cma_cgm_api",
    cmaFallResult.success ? "success" : cmaFallResult.noData ? "no_data" : "error",
    cmaFallResult.error ?? null,
    cmaFallResult.raw ?? null
  );
}

export function shouldTryCma(CMA_PREFIXES: RegExp, containerNumber: string, MAERSK_PREFIXES_FC: RegExp) {
  return (
    !CMA_PREFIXES.test(containerNumber) && !MAERSK_PREFIXES_FC.test(containerNumber) && cmaCgmApiProvider.isConfigured()
  );
}
