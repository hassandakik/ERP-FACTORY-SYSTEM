// Extracted from ./parcels-app.ts to keep that module under the source-size cap.
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { containers } from "../../../shared/schema";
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
import { logAndConfirmEta, logEtaResolution, resolveEtaFromProvider } from "./eta";
import { trackViaParcelsAppApi } from "./parcels-app-api";
import { saveDirectEvents, saveTrackingCheck } from "./persistence";
import { check17trackQuota } from "./quotas";
import { CMA_PREFIXES } from "./validation-progress";

export async function trackViaCmaProviders(
  containerId: number,
  containerNumber: string,
  detectedCarrier: string | null,
  fallbackReason: string | null,
  now: Date,
  currentEta: string | null,
  destinationCountry?: string
) {
  // ── CMA provider chain ────────────────────────────────────────────────────────
  // Priority order:
  //   1. CMA CGM Official DCSA API (api key, most accurate ETA)
  //   2. CMA CGM public JSON endpoint (free, no key, often blocked by DataDome)
  //   3. 17track
  //   4. ParcelsApp API
  if (CMA_PREFIXES.test(containerNumber)) {
    logger.info(`[ContainerTracking] ${containerNumber}: CMA detected — trying CMA CGM official API...`);

    const context = { containerId, containerNumber, now, currentEta, detectedCarrier, fallbackReason };
    const tracked =
      (await tryCmaOfficial(context)) ?? (await tryCmaPublic(context)) ?? (await tryCmaSeventeenTrack(context));

    if (tracked) return tracked;

    // ParcelsApp website (scraped via Puppeteer) has no CMA CGM data — skip it.
    // Go straight to the ParcelsApp v3 API which may have broader carrier coverage.
    return {
      done: true as const,
      value: await trackViaParcelsAppApi(
        containerId,
        containerNumber,
        null,
        fallbackReason,
        now,
        currentEta,
        destinationCountry
      ),
    };
  }
  return { done: false as const };
}
type CmaContext = {
  containerId: number;
  containerNumber: string;
  now: Date;
  currentEta: string | null;
  detectedCarrier: string | null;
  fallbackReason?: string | null;
};
async function tryCmaOfficial({
  containerId,
  containerNumber,
  now,
  currentEta,
  detectedCarrier,
  fallbackReason,
}: CmaContext) {
  // ── Step 1: CMA CGM Official DCSA Track & Trace API ──────────────────────
  if (cmaCgmApiProvider.isConfigured()) {
    const apiResult = await cmaCgmApiProvider.track(containerNumber);
    await recordCmaTrackingAttempt(saveTrackingCheck, containerId, "cma_cgm_api", apiResult);

    if (cmaTrackingHasData("cma_cgm_api", apiResult)) {
      await saveDirectEvents(containerId, apiResult);
      const { eta: finalEta, source: etaSrc } = resolveEtaFromProvider(
        apiResult.eta ?? null,
        apiResult.events,
        currentEta
      );
      logEtaResolution(containerNumber, "cma_cgm_api", currentEta, apiResult.eta ?? null, finalEta, etaSrc);
      const updateSet: Record<string, unknown> = {
        ...cmaTrackingUpdate("cma_cgm_api", apiResult, now, detectedCarrier),
        trackingFallbackUsed: !!fallbackReason,
        trackingFallbackReason: fallbackReason,
      };
      if (finalEta) {
        updateSet.eta = finalEta;
        updateSet.etaSource = etaSrc;
      }
      await db.update(containers).set(updateSet).where(eq(containers.id, containerId));
      await logAndConfirmEta(
        containerId,
        containerNumber,
        currentEta,
        finalEta,
        etaSrc,
        "cma_cgm_api",
        !finalEta ? "no ETA from CMA CGM official API" : undefined
      );
      logger.info(
        `[ContainerTracking] ${containerNumber} → cma_cgm_api: status=${apiResult.latestStatus ?? "?"} eta=${finalEta ?? "none"}`
      );
      return cmaTrackingSuccess(apiResult, now);
    }

    logger.info(
      `[ContainerTracking] ${containerNumber}: CMA official API returned no data (${apiResult.error}) — trying public endpoint...`
    );
  }
  return null;
}

async function tryCmaPublic({
  containerId,
  containerNumber,
  now,
  currentEta,
  detectedCarrier,
  fallbackReason,
}: CmaContext) {
  if (cmaPublicProvider.isEnabled()) {
    const cmaResult = await cmaPublicProvider.track(containerNumber);
    await recordCmaTrackingAttempt(saveTrackingCheck, containerId, "cma_public", cmaResult);

    if (cmaTrackingHasData("cma_public", cmaResult)) {
      await saveDirectEvents(containerId, cmaResult);
      const { eta: finalEta, source: etaSrc } = resolveEtaFromProvider(
        cmaResult.eta ?? null,
        cmaResult.events,
        currentEta
      );
      logEtaResolution(containerNumber, "cma_public", currentEta, cmaResult.eta ?? null, finalEta, etaSrc);
      const updateSet: Record<string, unknown> = {
        ...cmaTrackingUpdate("cma_public", cmaResult, now, detectedCarrier),
        trackingFallbackUsed: !!fallbackReason,
        trackingFallbackReason: fallbackReason,
      };
      if (finalEta) {
        updateSet.eta = finalEta;
        updateSet.etaSource = etaSrc;
      }
      await db.update(containers).set(updateSet).where(eq(containers.id, containerId));
      await logAndConfirmEta(
        containerId,
        containerNumber,
        currentEta,
        finalEta,
        etaSrc,
        "cma_public",
        !finalEta ? "no ETA from CMA public endpoint" : undefined
      );
      logger.info(`[ContainerTracking] ${containerNumber} → cma_public: status=${cmaResult.latestStatus ?? "?"}`);
      return cmaTrackingSuccess(cmaResult, now);
    }

    logger.info(
      `[ContainerTracking] ${containerNumber}: CMA public endpoint failed (${cmaResult.error}) — trying 17track...`
    );
  }
  return null;
}

async function tryCmaSeventeenTrack({
  containerId,
  containerNumber,
  now,
  currentEta,
  detectedCarrier,
  fallbackReason,
}: CmaContext) {
  // 17track handles CMA well — try it before burning ParcelsApp quota
  if (seventeenTrack.isConfigured()) {
    const quotaOk17 = await check17trackQuota();
    if (quotaOk17) {
      logger.info(`[ContainerTracking] ${containerNumber}: trying 17track for CMA (carrier=100755)...`);
      const result17 = await seventeenTrack.track(containerNumber, seventeenTrack.CARRIER_CODES.CMA);
      await recordCmaTrackingAttempt(saveTrackingCheck, containerId, "17track", result17);
      if (cmaTrackingHasData("17track", result17)) {
        await saveDirectEvents(containerId, result17);
        const { eta: finalEta, source: etaSrc } = resolveEtaFromProvider(
          result17.eta ?? null,
          result17.events,
          currentEta
        );
        logEtaResolution(containerNumber, "17track", currentEta, result17.eta ?? null, finalEta, etaSrc);
        const updateSet: Record<string, unknown> = {
          ...cmaTrackingUpdate("17track", result17, now, detectedCarrier),
          trackingFallbackUsed: !!fallbackReason,
          trackingFallbackReason: fallbackReason,
        };
        if (finalEta) {
          updateSet.eta = finalEta;
          updateSet.etaSource = etaSrc;
        }
        await db.update(containers).set(updateSet).where(eq(containers.id, containerId));
        await logAndConfirmEta(
          containerId,
          containerNumber,
          currentEta,
          finalEta,
          etaSrc,
          "17track",
          !finalEta ? "17track returned no ETA" : undefined
        );
        logger.info(`[ContainerTracking] ${containerNumber} → 17track (CMA): status=${result17.latestStatus ?? "?"}`);
        return cmaTrackingSuccess(result17, now);
      }
      logger.info(
        `[ContainerTracking] ${containerNumber}: 17track failed for CMA (${result17.error}) — trying ParcelsApp scraper...`
      );
    }
  }
  return null;
}
