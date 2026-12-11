import { db } from "../../db";
import { logger } from "../../lib/logger";
import { factoryContainers } from "../../../shared/schema";
import { eq } from "drizzle-orm";
import { ep } from "./progress-quota";
import { trackViaHttpScraperAndMaersk } from "./trackViaHttpScraperAndMaersk";
import { trackViaCmaProviders } from "./trackViaCmaProviders";
import { trackViaScrapersAndParcelsApi } from "./trackViaScrapersAndParcelsApi";

export async function trackViaParcelsApp(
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
  const trackViaHttpScraperAndMaerskResult = await trackViaHttpScraperAndMaersk(
    containerId,
    containerNumber,
    detectedCarrier,
    now,
    currentEta
  );
  if (trackViaHttpScraperAndMaerskResult.done) return trackViaHttpScraperAndMaerskResult.value;
  const { CMA_PREFIXES } = trackViaHttpScraperAndMaerskResult;
  const trackViaCmaProvidersResult = await trackViaCmaProviders(
    { CMA_PREFIXES },
    containerId,
    containerNumber,
    detectedCarrier,
    fallbackReason,
    now,
    currentEta,
    destinationCountry,
    manualCarrierHint
  );
  if (trackViaCmaProvidersResult.done) return trackViaCmaProvidersResult.value;
  const { MAERSK_PREFIXES_FC } = trackViaCmaProvidersResult;
  const trackViaScrapersAndParcelsApiResult = await trackViaScrapersAndParcelsApi(
    { CMA_PREFIXES, MAERSK_PREFIXES_FC },
    containerId,
    containerNumber,
    detectedCarrier,
    now,
    currentEta,
    destinationCountry,
    manualCarrierHint
  );
  if (trackViaScrapersAndParcelsApiResult.done) return trackViaScrapersAndParcelsApiResult.value;
  const { finalEta, lastDescription, lastEventDate, lastLocation, lastStatus } = trackViaScrapersAndParcelsApiResult;
  await saveParcelsAppTrackingResult(
    { finalEta, lastDescription, lastEventDate, lastStatus },
    containerId,
    containerNumber,
    detectedCarrier,
    fallbackReason,
    now
  );
  return { success: true, lastStatus, lastLocation, lastDescription, lastCheckedAt: now, error: null };
}

async function saveParcelsAppTrackingResult(
  {
    finalEta,
    lastDescription,
    lastEventDate,
    lastStatus,
  }: Pick<
    Extract<Awaited<ReturnType<typeof trackViaScrapersAndParcelsApi>>, { done: false }>,
    "finalEta" | "lastDescription" | "lastEventDate" | "lastStatus"
  >,
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  fallbackReason: string | null,
  now: Date
) {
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

  ep(containerId, "ParcelsApp API", "success", lastStatus ?? "got data");
  logger.info(`[FactoryTracking] ${containerNumber} → parcelsapp: status=${lastStatus ?? "?"}`);
  return {};
}
