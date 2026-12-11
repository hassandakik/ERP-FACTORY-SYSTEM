/**
 * Phase 5 faster remote viewing: the reviewed capture cadence. The transport
 * contracts are exercised elsewhere: conditional polling, frame limits,
 * producer back-pressure, reconnect jitter and mount order in
 * tests/screen-feed-conditional-polling.test.ts and
 * tests/screen-feed-hardening-mount-order.test.ts; the fast-mode default and
 * its opt-out in tests/remote-support-runtime-branches-coverage.test.ts; the
 * serialized, dirty-driven, hidden-tab-aware capture (class and style changes
 * included) in tests/ui/screen-feed-hook-behavior.test.tsx; viewer fallback
 * polling in tests/ui/screen-feed-transport-behavior.test.ts; and portal-scoped,
 * debounced viewer discovery in tests/ui/remote-controller-watch-target.test.tsx.
 */
import { describe, expect, it } from "vitest";
import {
  ACTIVE_CAPTURE_DELAY_MS,
  ACTIVE_CAPTURE_MIN_GAP_MS,
  FAILED_CAPTURE_BACKOFF_MS,
  IDLE_REFRESH_MS,
} from "../client/src/hooks/screen-feed-capture-policy";

describe("Phase 5 faster remote viewing cadence", () => {
  it("uses a low-impact capture cadence instead of the old 150ms loop", () => {
    // The 850 ms floor this once required was layered on the HTTP/base64 upload
    // limiter. Phase 13-14 removed that limiter and the per-frame base64 encode,
    // and replaced the hard floor with an adaptive duty ceiling, so the reviewed
    // gap is 220 ms. It still has to stay clear of the old free-running loop.
    expect(ACTIVE_CAPTURE_MIN_GAP_MS).toBeGreaterThanOrEqual(200);
    expect(ACTIVE_CAPTURE_DELAY_MS).toBe(ACTIVE_CAPTURE_MIN_GAP_MS);
    expect(IDLE_REFRESH_MS).toBeGreaterThanOrEqual(60_000);
    expect(FAILED_CAPTURE_BACKOFF_MS).toBeGreaterThanOrEqual(3_000);
  });
});
