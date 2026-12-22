// Extracted from ./track-one.ts
import { db } from "../../db";
import { factoryContainers } from "../../../shared/schema";
import { eq } from "drizzle-orm";
import { trackContainer, deriveLastStatus, deriveLastLocation, deriveLastEventDate } from "../../lib/parcelsAppClient";
import { extractVesselIdentity, saveVesselMapping } from "../ais/vesselMapping";
import { resolveEtaFromShipment, saveParcelsAppEvents, saveTrackingCheck } from "./persistence";
import { ep } from "./progress-quota";

export async function trackViaParcelsAppFallback(
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  fallbackReason: string | null,
  now: Date,
  currentEta: string | null,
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
  if (!process.env.PARCELSAPP_API_KEY) {
    const noProviderError = "No tracking provider configured";
    await db
      .update(factoryContainers)
      .set({ trackingLastCheckedAt: now, trackingError: noProviderError })
      .where(eq(factoryContainers.id, containerId));
    return {
      success: false,
      lastStatus: null,
      lastLocation: null,
      lastDescription: null,
      lastCheckedAt: now,
      error: noProviderError,
    };
  }
  ep(containerId, "ParcelsApp API", "running");
  const effectiveHint = resolveEffectiveHint(manualCarrierHint, detectedCarrier);
  const result = await trackWithHintFallback(containerId, containerNumber, destinationCountry, effectiveHint);
  if (!result.success || !result.shipment) {
    const resolveTrackingError = () =>
      result.timedOut ? `Carrier timed out (dest=${destinationCountry})` : (result.error ?? "Tracking failed");
    const errMsg = resolveTrackingError();
    await db
      .update(factoryContainers)
      .set({ trackingLastCheckedAt: now, trackingError: errMsg, trackingProvider: "parcelsapp" })
      .where(eq(factoryContainers.id, containerId));
    return {
      success: false,
      lastStatus: null,
      lastLocation: null,
      lastDescription: null,
      lastCheckedAt: now,
      error: errMsg,
    };
  }
  const shipment = result.shipment;
  const lastStatus = deriveLastStatus(shipment),
    lastLocation = deriveLastLocation(shipment),
    lastEventDate = deriveLastEventDate(shipment),
    lastDescription = shipment.states?.[0]?.description ?? null;
  const identity = extractVesselIdentity(result.rawResponse ?? shipment);
  if (identity)
    await saveVesselMapping(containerId, {
      ...identity,
      carrier: detectedCarrier,
      source: "parcelsapp",
      confidence: identity.mmsi || identity.imo ? "verified" : "probable",
    });
  const { eta: finalEta } = resolveEtaFromShipment(shipment, currentEta);
  await saveParcelsAppEvents(containerId, shipment);
  const updateSet: Record<string, unknown> = {
    trackingLastCheckedAt: now,
    trackingLastStatus: lastStatus,
    trackingLastEventDate: lastEventDate,
    trackingLastDescription: lastDescription,
    trackingError: null,
    trackingChangedAt: now,
    trackingProvider: "parcelsapp",
    trackingDetectedCarrier: detectedCarrier,
    trackingFallbackUsed: !!fallbackReason,
    trackingFallbackReason: fallbackReason,
  };
  if (finalEta) updateSet.arrivalDate = finalEta;
  await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
  return { success: true, lastStatus, lastLocation, lastDescription, lastCheckedAt: now, error: null };
}

function resolveEffectiveHint(manualCarrierHint: string | null, detectedCarrier: string | null) {
  return manualCarrierHint || (detectedCarrier && detectedCarrier !== "OTHER" ? detectedCarrier : null);
}

function retryTracking(containerNumber: string, destinationCountry: string, effectiveHint: string | null) {
  return trackContainer(containerNumber, destinationCountry, effectiveHint ?? undefined);
}

async function trackWithHintFallback(
  containerId: number,
  containerNumber: string,
  destinationCountry: string,
  effectiveHint: string | null
) {
  let result = await retryTracking(containerNumber, destinationCountry, effectiveHint);
  await saveTrackingCheck(
    containerId,
    "parcelsapp",
    result.success ? "success" : result.timedOut ? "timeout" : "error",
    result.error ?? null,
    result.rawResponse
  );
  if (result.timedOut && effectiveHint) {
    ep(containerId, "ParcelsApp API (retry no hint)", "running");
    const retryResult = await trackContainer(containerNumber, destinationCountry, undefined);
    await saveTrackingCheck(
      containerId,
      "parcelsapp_retry_no_hint",
      retryResult.success ? "success" : retryResult.timedOut ? "timeout" : "error",
      retryResult.error ?? null,
      retryResult.rawResponse
    );
    if (retryResult.success && retryResult.shipment) result = { ...retryResult, rawResponse: retryResult.rawResponse };
  }
  return result;
}
