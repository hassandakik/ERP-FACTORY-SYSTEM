// Extracted from ./use-screen-feed.ts to keep that module under the source-size cap.
import { useEffect, useRef } from "react";
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { ACTIVE_CAPTURE_MIN_GAP_MS } from "./screen-feed-capture-policy";
import { startScreenFeedSession } from "./screenFeedSession";

export function useScreenFeed() {
  const busyRef = useRef(false);
  const watchedRef = useRef(false);
  const fastModeRef = useRef(false);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureDueAtRef = useRef(0);
  const pointerTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pointerRef = useRef<ScreenFeedCursorEvent | null>(null);
  const lastSentPointerRef = useRef<ScreenFeedCursorEvent | null>(null);
  const lastSignatureRef = useRef<string | null>(null);
  const lastUploadedClickTsRef = useRef(0);
  const lastCaptureAtRef = useRef(0);
  const lastInteractionAtRef = useRef(0);
  const dirtyRef = useRef(false);
  const dirtySinceRef = useRef(0);
  const pendingMinGapRef = useRef(ACTIVE_CAPTURE_MIN_GAP_MS);
  const lastCaptureDurationRef = useRef(0);
  const consecutiveFailuresRef = useRef(0);

  useEffect(
    () =>
      startScreenFeedSession({
        busyRef,
        watchedRef,
        fastModeRef,
        captureTimerRef,
        captureDueAtRef,
        pointerTimerRef,
        pointerRef,
        lastSentPointerRef,
        lastSignatureRef,
        lastUploadedClickTsRef,
        lastCaptureAtRef,
        lastInteractionAtRef,
        dirtyRef,
        dirtySinceRef,
        pendingMinGapRef,
        lastCaptureDurationRef,
        consecutiveFailuresRef,
      }),
    []
  );
}
