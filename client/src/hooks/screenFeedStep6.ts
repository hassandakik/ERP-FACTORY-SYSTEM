// Extracted from ./use-screen-feedUseScreenFeed.ts
import { screenFeedStep1 } from "./screenFeedStep1";
import type { RefObject } from "react";

export function screenFeedStep6(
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
  const step1Result = screenFeedStep1(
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
  const { completeCaptureCycle } = step1Result;
  return { completeCaptureCycle };
}
