// Extracted from ./use-screen-feedUseScreenFeed.ts
import { type ClickEvent } from "./loadScreenFeedCaptureEngine";
import type { RefObject } from "react";

export function screenFeedCaptureTimer(
  captureTimerRef: RefObject<NodeJS.Timeout | null>,
  captureDueAtRef: RefObject<number>
) {
  const clickBuffer: ClickEvent[] = [];
  const trackedScrollElements = new Set<HTMLElement>();

  const clearCaptureTimer = () => {
    if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
    captureTimerRef.current = null;
    captureDueAtRef.current = 0;
  };
  return { clickBuffer, trackedScrollElements, clearCaptureTimer };
}
