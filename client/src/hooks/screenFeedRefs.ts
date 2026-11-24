// Extracted from ./use-screen-feed-state.ts
import type { RefObject } from "react";
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { ACTIVE_CAPTURE_MIN_GAP_MS } from "./screen-feed-capture-policy";

/** The mutable capture state `useScreenFeed` keeps across renders. */
export interface ScreenFeedRefs {
  busyRef: RefObject<boolean>;
  watchedRef: RefObject<boolean>;
  fastModeRef: RefObject<boolean>;
  captureTimerRef: RefObject<ReturnType<typeof setTimeout> | null>;
  captureDueAtRef: RefObject<number>;
  pointerTimerRef: RefObject<ReturnType<typeof setInterval> | null>;
  pointerRef: RefObject<ScreenFeedCursorEvent | null>;
  lastSentPointerRef: RefObject<ScreenFeedCursorEvent | null>;
  lastSignatureRef: RefObject<string | null>;
  lastUploadedClickTsRef: RefObject<number>;
  lastCaptureAtRef: RefObject<number>;
  lastInteractionAtRef: RefObject<number>;
  dirtyRef: RefObject<boolean>;
  dirtySinceRef: RefObject<number>;
  pendingMinGapRef: RefObject<number>;
  lastCaptureDurationRef: RefObject<number>;
  consecutiveFailuresRef: RefObject<number>;
}

/** Mark the feed dirty now; the first mark of a dirty period starts its latency clock at the active gap. */
export function flagScreenFeedDirty(refs: Pick<ScreenFeedRefs, "dirtyRef" | "dirtySinceRef" | "pendingMinGapRef">) {
  if (!refs.dirtyRef.current) {
    refs.dirtySinceRef.current = Date.now();
    refs.pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
  }
  refs.dirtyRef.current = true;
}
