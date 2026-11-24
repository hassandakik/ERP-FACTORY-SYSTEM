// Extracted from ./use-screen-feedUseScreenFeed.ts
import { ACTIVE_CAPTURE_MIN_GAP_MS } from "./screen-feed-capture-policy";
import type { RefObject } from "react";

export function screenFeedCaptureCycle(
  lastCaptureAtRef: RefObject<number>,
  lastCaptureDurationRef: RefObject<number>,
  watchedRef: RefObject<boolean>,
  dirtyRef: RefObject<boolean>,
  dirtySinceRef: RefObject<number>,
  pendingMinGapRef: RefObject<number>,
  lastSignatureRef: RefObject<string | null>,
  lastUploadedClickTsRef: RefObject<number>,
  consecutiveFailuresRef: RefObject<number>
) {
  function completeCaptureCycle(result: {
    uploaded: boolean;
    unchanged: boolean;
    failed: boolean;
    cancelled: boolean;
    signature: string | null;
    latestClickTs: number;
    durationMs: number;
  }) {
    lastCaptureAtRef.current = Date.now();
    lastCaptureDurationRef.current = Math.max(0, result.durationMs);
    if (result.cancelled) {
      if (watchedRef.current && document.visibilityState === "visible") {
        if (!dirtyRef.current) {
          dirtySinceRef.current = Date.now();
          pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
        }
        dirtyRef.current = true;
      }
      return;
    }
    if (result.uploaded) {
      lastSignatureRef.current = result.signature;
      lastUploadedClickTsRef.current = result.latestClickTs;
    } else if (result.unchanged && result.signature) {
      lastSignatureRef.current = result.signature;
    }
    if (!result.failed) consecutiveFailuresRef.current = 0;
    if (result.failed) {
      consecutiveFailuresRef.current += 1;
      if (!dirtyRef.current) {
        dirtySinceRef.current = Date.now();
        pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
      }
      dirtyRef.current = true;
    }
  }
  return { completeCaptureCycle };
}
