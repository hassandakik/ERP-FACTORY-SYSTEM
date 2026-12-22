// Extracted from ./parcels-app.ts to keep that module under the source-size cap.
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { factoryContainers } from "../../../shared/schema";
import { eq } from "drizzle-orm";
import {
  cmaTrackingHasData,
  cmaTrackingSuccess,
  cmaTrackingUpdate,
  recordCmaTrackingAttempt,
} from "../../lib/trackingProviders/cmaTrackingOutcome";
import * as seventeenTrack from "../../lib/trackingProviders/seventeenTrackProvider";
import * as cmaPublicProvider from "../../lib/trackingProviders/cmaPublicProvider";
import * as cmaCgmApiProvider from "../../lib/trackingProviders/cmaCgmApiProvider";
import { resolveEtaFromProvider, saveDirectEvents, saveTrackingCheck } from "./persistence";
import { check17trackQuota, ep } from "./progress-quota";
import { trackViaParcelsAppFallback } from "./parcels-app-fallback";
import { trackViaHttpScraperAndMaersk } from "./trackViaHttpScraperAndMaersk";

export async function trackViaCmaProviders(
  {
    CMA_PREFIXES,
  }: Pick<Extract<Awaited<ReturnType<typeof trackViaHttpScraperAndMaersk>>, { done: false }>, "CMA_PREFIXES">,
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  fallbackReason: string | null,
  now: Date,
  currentEta: string | null,
  destinationCountry: string,
  manualCarrierHint: string | null
) {
  // ── CMA CGM provider chain ─────────────────────────────────────────────────
  // CMA_PREFIXES already defined above (before the HTTP scraper block).
  if (CMA_PREFIXES.test(containerNumber)) {
    logger.info(`[FactoryTracking] ${containerNumber}: CMA detected — trying carrier-specific providers...`);

    const context = { containerId, containerNumber, now, currentEta, detectedCarrier };
    const tracked =
      (await tryCmaOfficial(context)) ?? (await tryCmaPublic(context)) ?? (await tryCmaSeventeenTrack(context));

    if (tracked) return tracked;

    // Fall through to ParcelsApp for CMA (skip generic Puppeteer / 17track blocks)
    return {
      done: true as const,
      value: await trackViaParcelsAppFallback(
        containerId,
        containerNumber,
        detectedCarrier,
        fallbackReason,
        now,
        currentEta,
        destinationCountry,
        manualCarrierHint
      ),
    };
  }

  // ── CMA CGM API — leasing / unknown-carrier containers ───────────────────────
  // Leasing containers (TCNU, TIIU, UETU, ECNU…) may be shipped by CMA CGM.
  // The DCSA API looks up by equipmentReference regardless of container prefix;
  // if the box is on a CMA vessel we get full tracking — a 404/no_data comes
  // back quickly for non-CMA cargo so the overhead is negligible.
  // Maersk and CMA-prefix containers are already handled above.
  // Note: CAJU is a CMA CGM prefix — excluded from Maersk regex intentionally.
  const MAERSK_PREFIXES_FC = /^(MAEU|MSKU|MRKU|MRSU|HASU|HJSC|HJCU|SUDU|SAFM)/i;
  return { done: false as const, MAERSK_PREFIXES_FC };
}
type CmaContext = {
  containerId: number;
  containerNumber: string;
  now: Date;
  currentEta: string | null;
  detectedCarrier: string | null;
  fallbackReason?: string | null;
};
async function tryCmaOfficial({ containerId, containerNumber, now, currentEta, detectedCarrier }: CmaContext) {
  // Step 1: CMA CGM Official DCSA API (needs API key)
  if (cmaCgmApiProvider.isConfigured()) {
    ep(containerId, "CMA CGM API", "running");
    const apiResult = await cmaCgmApiProvider.track(containerNumber);
    await recordCmaTrackingAttempt(saveTrackingCheck, containerId, "cma_cgm_api", apiResult);

    if (cmaTrackingHasData("cma_cgm_api", apiResult)) {
      await saveDirectEvents(containerId, apiResult);
      const { eta: finalEta } = resolveEtaFromProvider(apiResult.eta ?? null, apiResult.events, currentEta);
      const updateSet = cmaTrackingUpdate("cma_cgm_api", apiResult, now, detectedCarrier);
      if (finalEta) updateSet.arrivalDate = finalEta;
      await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
      ep(containerId, "CMA CGM API", "success", apiResult.latestStatus ?? "got data");
      logger.info(`[FactoryTracking] ${containerNumber} → cma_cgm_api: status=${apiResult.latestStatus ?? "?"}`);
      return cmaTrackingSuccess(apiResult, now);
    }
    ep(containerId, "CMA CGM API", apiResult.noData ? "skip" : "fail", apiResult.error ?? "no data");
    logger.info(`[FactoryTracking] ${containerNumber}: CMA official API returned no data — trying public...`);
  } else {
    ep(containerId, "CMA CGM API", "skip", "CMA_CGM_API_KEY not configured");
  }
  return null;
}

async function tryCmaPublic({ containerId, containerNumber, now, currentEta, detectedCarrier }: CmaContext) {
  // Step 2: CMA CGM public endpoint (no key, sometimes blocked by DataDome)
  if (cmaPublicProvider.isEnabled()) {
    ep(containerId, "CMA public HTTP", "running");
    const cmaResult = await cmaPublicProvider.track(containerNumber);
    await recordCmaTrackingAttempt(saveTrackingCheck, containerId, "cma_public", cmaResult);

    if (cmaTrackingHasData("cma_public", cmaResult)) {
      await saveDirectEvents(containerId, cmaResult);
      const { eta: finalEta } = resolveEtaFromProvider(cmaResult.eta ?? null, cmaResult.events, currentEta);
      const updateSet = cmaTrackingUpdate("cma_public", cmaResult, now, detectedCarrier);
      if (finalEta) updateSet.arrivalDate = finalEta;
      await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
      ep(containerId, "CMA public HTTP", "success", cmaResult.latestStatus ?? "got data");
      logger.info(`[FactoryTracking] ${containerNumber} → cma_public: status=${cmaResult.latestStatus ?? "?"}`);
      return cmaTrackingSuccess(cmaResult, now);
    }
    ep(containerId, "CMA public HTTP", cmaResult.blocked ? "blocked" : "fail", cmaResult.error ?? "no data");
    logger.info(`[FactoryTracking] ${containerNumber}: CMA public failed — trying 17track...`);
  } else {
    ep(containerId, "CMA public HTTP", "skip", "not enabled");
  }
  return null;
}

async function tryCmaSeventeenTrack({ containerId, containerNumber, now, currentEta, detectedCarrier }: CmaContext) {
  // Step 3: 17track with CMA carrier code (skip generic 17track block below)
  if (seventeenTrack.isConfigured()) {
    const quotaOk17 = await check17trackQuota();
    if (quotaOk17) {
      ep(containerId, "17track API (CMA)", "running");
      const result17 = await seventeenTrack.track(containerNumber, seventeenTrack.CARRIER_CODES?.CMA);
      await recordCmaTrackingAttempt(saveTrackingCheck, containerId, "17track", result17);
      if (cmaTrackingHasData("17track", result17)) {
        await saveDirectEvents(containerId, result17);
        const { eta: finalEta } = resolveEtaFromProvider(result17.eta ?? null, result17.events, currentEta);
        const updateSet = cmaTrackingUpdate("17track", result17, now, detectedCarrier);
        if (finalEta) updateSet.arrivalDate = finalEta;
        await db.update(factoryContainers).set(updateSet).where(eq(factoryContainers.id, containerId));
        ep(containerId, "17track API (CMA)", "success", result17.latestStatus ?? "got data");
        logger.info(`[FactoryTracking] ${containerNumber} → 17track (CMA): status=${result17.latestStatus ?? "?"}`);
        return cmaTrackingSuccess(result17, now);
      }
      ep(containerId, "17track API (CMA)", "fail", result17.error ?? "no data");
    }
  }
  return null;
}
