import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { factoryContainers } from "../../../shared/schema";
import { eq } from "drizzle-orm";
import { resolveProvider } from "../../lib/trackingProviders/providerResolver";
import { refreshFactoryContainerEta as refreshJsonCargoEta } from "../factory-json-cargo-tracking/factoryJsonCargoTrackingService";
import { normalizeJsonCargoCarrier } from "../../lib/trackingProviders/jsonCargoProvider";
import { extractVesselIdentity, saveVesselMapping } from "../ais/vesselMapping";

import { trackViaParcelsApp } from "./parcels-app";
import { resolveEtaFromProvider, saveDirectEvents, saveTrackingCheck } from "./persistence";
import { ep, isValidContainerNumber } from "./progress-quota";
export { trackViaParcelsAppFallback } from "./parcels-app-fallback";

export async function trackOneContainer(
  containerId: number,
  containerNumber: string,
  destinationCountry: string = "Congo",
  manualCarrierHint: string | null = null
): Promise<{
  success: boolean;
  lastStatus: string | null;
  lastLocation: string | null;
  lastDescription: string | null;
  lastCheckedAt: Date;
  error: string | null;
}> {
  const now = new Date();
  const [currentRow] = await db
    .select({
      arrivalDate: factoryContainers.arrivalDate,
      trackingLastCheckedAt: factoryContainers.trackingLastCheckedAt,
      trackingCarrierHint: factoryContainers.trackingCarrierHint,
    })
    .from(factoryContainers)
    .where(eq(factoryContainers.id, containerId))
    .limit(1);
  let currentEta: string | null = currentRow?.arrivalDate ?? null;

  if (normalizeJsonCargoCarrier(currentRow?.trackingCarrierHint)) {
    ep(containerId, "JSON Cargo ETA", "running");
    try {
      const jc = await refreshJsonCargoEta(containerId);
      const updateEta = () => {
        if (jc.newEta) currentEta = jc.newEta;
        if (jc.status === "skipped_recent") ep(containerId, "JSON Cargo ETA", "skip", jc.message);
        else if (jc.status === "updated" || jc.status === "unchanged") {
          ep(containerId, "JSON Cargo ETA", "success", jc.message);
          logger.info(`[FactoryTracking] ${containerNumber}: jsoncargo → ${jc.status} (${jc.message})`);
        } else {
          ep(containerId, "JSON Cargo ETA", "fail", jc.message);
          logger.info(`[FactoryTracking] ${containerNumber}: jsoncargo → ${jc.status} (${jc.message})`);
        }
      };
      updateEta();
    } catch (err: unknown) {
      const recordAttempt = () => {
        ep(containerId, "JSON Cargo ETA", "fail", getErrorMessage(err) ?? "Unexpected error");
        logger.warn(`[FactoryTracking] : jsoncargo pre-check error`, { error: getErrorMessage(err) ?? err });
      };
      recordAttempt();
    }
  }

  if (!isValidContainerNumber(containerNumber)) {
    const errMsg = `Invalid container number format: "${containerNumber}" (must be 4 letters + 7 digits)`;
    await saveTrackingCheck(containerId, "skipped", "invalid_container_number", errMsg, null);
    await db
      .update(factoryContainers)
      .set({ trackingLastCheckedAt: now, trackingError: errMsg })
      .where(eq(factoryContainers.id, containerId));
    return buildTrackingResult(now, errMsg);
  }

  const { detectedCarrier, tryDirect } = resolveProvider(containerNumber);
  let lastDirectFallbackReason: string | null = null;
  for (const attempt of tryDirect) {
    const result = await attempt();
    const applyTrackingSuccess = async () => {
      if (result.success) {
        await saveDirectEvents(containerId, result);
        await saveTrackingCheck(containerId, result.provider, "success", null, result.raw);
        const identity = result.vessel ?? extractVesselIdentity(result.raw);
        if (identity) {
          await saveVesselMapping(containerId, {
            ...identity,
            carrier: result.carrier ?? detectedCarrier,
            source: result.provider,
            confidence: identity.mmsi || identity.imo ? "verified" : "probable",
          });
        }
        const { eta: finalEta } = resolveEtaFromProvider(result.eta ?? null, result.events, currentEta);
        const updateSet: Record<string, unknown> = {
          trackingLastCheckedAt: now,
          trackingLastStatus: result.latestStatus,
          trackingLastEventDate: result.latestEventDate,
          trackingLastDescription: result.latestDescription,
          trackingError: null,
          trackingChangedAt: now,
          trackingProvider: result.provider,
          trackingDetectedCarrier: detectedCarrier,
        };
        if (finalEta) updateSet.arrivalDate = finalEta;
        await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
        return {
          value: {
            success: true,
            lastStatus: result.latestStatus,
            lastLocation: result.latestLocation,
            lastDescription: result.latestDescription,
            lastCheckedAt: now,
            error: null,
          },
        };
      }
      return null;
    };
    const applyTrackingSuccessResult = await applyTrackingSuccess();
    if (applyTrackingSuccessResult) return applyTrackingSuccessResult.value;
    const resolveCheckStatus = () => (result.blocked ? "blocked" : result.noData ? "no_data" : "error");
    const checkStatus = resolveCheckStatus();
    await saveTrackingCheck(containerId, result.provider, checkStatus, result.error ?? null, null);
    lastDirectFallbackReason = result.provider + "_failed";
  }
  return await trackViaParcelsApp(
    containerId,
    containerNumber,
    detectedCarrier,
    lastDirectFallbackReason,
    now,
    currentEta,
    destinationCountry,
    manualCarrierHint
  );
}

function buildTrackingResult(now: Date, errMsg: string) {
  return {
    success: false,
    lastStatus: null,
    lastLocation: null,
    lastDescription: null,
    lastCheckedAt: now,
    error: errMsg,
  };
}
