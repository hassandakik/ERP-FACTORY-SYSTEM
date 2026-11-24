// Extracted from ./use-screen-feed-state.ts
import { flagScreenFeedDirty, type ScreenFeedRefs } from "./screenFeedRefs";

export function screenFeedCaptureCycle(refs: ScreenFeedRefs) {
  const {
    lastCaptureAtRef,
    lastCaptureDurationRef,
    watchedRef,
    lastSignatureRef,
    lastUploadedClickTsRef,
    consecutiveFailuresRef,
  } = refs;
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
        flagScreenFeedDirty(refs);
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
      flagScreenFeedDirty(refs);
    }
  }
  return { completeCaptureCycle };
}
