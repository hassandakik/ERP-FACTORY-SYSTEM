import type { CarrierTrackResult } from "./types";

export type CmaTrackingProvider = "cma_cgm_api" | "cma_public" | "17track";

export function cmaTrackingCheckStatus(provider: CmaTrackingProvider, result: CarrierTrackResult): string {
  if (result.success) return "success";
  if (provider === "cma_public") return result.blocked ? "blocked" : "error";
  return result.noData ? "no_data" : "error";
}

/** 17track's established success contract differs from CMA's direct event providers. */
export function cmaTrackingHasData(provider: CmaTrackingProvider, result: CarrierTrackResult): boolean {
  if (!result.success) return false;
  return provider === "17track" || Boolean(result.latestStatus) || result.events.length > 0;
}

type TrackingCheckWriter = (
  containerId: number,
  provider: string,
  status: string,
  errorMessage: string | null,
  rawResponse: unknown
) => Promise<void>;

/** Keep the caller's persistence adapter; no cross-domain container lookup. */
export async function recordCmaTrackingAttempt(
  write: TrackingCheckWriter,
  containerId: number,
  provider: CmaTrackingProvider,
  result: CarrierTrackResult
): Promise<void> {
  await write(
    containerId,
    provider,
    cmaTrackingCheckStatus(provider, result),
    result.error ?? null,
    provider === "17track" ? result.raw : (result.raw ?? null)
  );
}

export function cmaTrackingUpdate(
  provider: CmaTrackingProvider,
  result: CarrierTrackResult,
  now: Date,
  detectedCarrier: string | null
): Record<string, unknown> {
  return {
    trackingLastCheckedAt: now,
    trackingLastStatus: result.latestStatus,
    trackingLastEventDate: result.latestEventDate,
    trackingLastDescription: result.latestDescription,
    trackingError: null,
    trackingChangedAt: now,
    trackingProvider: provider,
    trackingDetectedCarrier: detectedCarrier,
  };
}

export function cmaTrackingSuccess(result: CarrierTrackResult, now: Date) {
  return {
    done: true as const,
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
