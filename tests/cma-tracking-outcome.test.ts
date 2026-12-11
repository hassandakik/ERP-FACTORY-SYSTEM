import { describe, expect, it, vi } from "vitest";
import {
  cmaTrackingCheckStatus,
  cmaTrackingHasData,
  cmaTrackingSuccess,
  cmaTrackingUpdate,
  recordCmaTrackingAttempt,
} from "../server/lib/trackingProviders/cmaTrackingOutcome";
import type { CarrierTrackResult } from "../server/lib/trackingProviders/types";

const now = new Date("2026-11-27T10:00:00.000Z");
function result(overrides: Partial<CarrierTrackResult> = {}): CarrierTrackResult {
  return {
    success: true,
    provider: "cma_cgm_api",
    carrier: "CMA",
    containerNumber: "CMAU1234567",
    latestStatus: "In transit",
    latestLocation: "Port",
    latestEventDate: now,
    latestDescription: "Departed",
    eta: "2026-12-10",
    events: [],
    raw: { provider: "fixture" },
    ...overrides,
  };
}

describe("shared CMA tracking outcomes", () => {
  it("preserves provider-specific success and failure semantics", () => {
    const empty = result({ latestStatus: null });
    expect(cmaTrackingHasData("cma_cgm_api", empty)).toBe(false);
    expect(cmaTrackingHasData("cma_public", empty)).toBe(false);
    expect(cmaTrackingHasData("17track", empty)).toBe(true);
    expect(cmaTrackingHasData("17track", result({ success: false }))).toBe(false);
    expect(cmaTrackingCheckStatus("cma_public", result({ success: false, blocked: true }))).toBe("blocked");
    expect(cmaTrackingCheckStatus("cma_cgm_api", result({ success: false, noData: true }))).toBe("no_data");
    expect(cmaTrackingCheckStatus("17track", result({ success: false }))).toBe("error");
  });

  it("uses the supplied persistence adapter and records exactly one check", async () => {
    const write = vi.fn(async () => undefined);
    await recordCmaTrackingAttempt(write, 5, "cma_public", result({ success: false, blocked: true, raw: undefined }));
    expect(write).toHaveBeenCalledExactlyOnceWith(5, "cma_public", "blocked", null, null);
    write.mockClear();
    await recordCmaTrackingAttempt(write, 9, "17track", result({ raw: undefined }));
    expect(write).toHaveBeenCalledExactlyOnceWith(9, "17track", "success", null, undefined);
  });

  it("does not write ERP or Factory-specific ETA or fallback fields into the common projection", () => {
    const data = result();
    const update = cmaTrackingUpdate("cma_cgm_api", data, now, "CMA");
    expect(update).toEqual({
      trackingLastCheckedAt: now,
      trackingLastStatus: data.latestStatus,
      trackingLastEventDate: now,
      trackingLastDescription: data.latestDescription,
      trackingError: null,
      trackingChangedAt: now,
      trackingProvider: "cma_cgm_api",
      trackingDetectedCarrier: "CMA",
    });
    expect(cmaTrackingSuccess(data, now)).toEqual({
      done: true,
      value: {
        success: true,
        lastStatus: data.latestStatus,
        lastLocation: data.latestLocation,
        lastDescription: data.latestDescription,
        lastCheckedAt: now,
        error: null,
      },
    });
  });
});
