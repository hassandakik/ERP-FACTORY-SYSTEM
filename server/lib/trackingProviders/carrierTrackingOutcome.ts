import type { CarrierTrackResult } from "./types";

type LatestEvent = Pick<
  CarrierTrackResult,
  "latestStatus" | "latestLocation" | "latestDescription" | "latestEventDate"
>;

/** The container columns every carrier's successful answer sets. */
export function carrierTrackingUpdate(
  provider: string,
  result: LatestEvent,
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

export function carrierTrackingSuccess(result: LatestEvent, now: Date) {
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
