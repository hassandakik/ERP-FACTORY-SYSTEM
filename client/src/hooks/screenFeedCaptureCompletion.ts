// Extracted from ./use-screen-feedUseScreenFeed.ts
import { screenFeedCaptureCycle } from "./screenFeedCaptureCycle";
import type { RefObject } from "react";

export function screenFeedCaptureCompletion(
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
  const screenFeedCaptureCycleResult = screenFeedCaptureCycle(
    lastCaptureAtRef,
    lastCaptureDurationRef,
    watchedRef,
    dirtyRef,
    dirtySinceRef,
    pendingMinGapRef,
    lastSignatureRef,
    lastUploadedClickTsRef,
    consecutiveFailuresRef
  );
  const { completeCaptureCycle } = screenFeedCaptureCycleResult;
  return { completeCaptureCycle };
}
