// Extracted from ./use-screen-feed-state.ts
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { sendScreenFeedControlMessage } from "@/lib/screen-feed-binary-transport";
import { POINTER_INTERVAL_MS, cursorsDiffer } from "./loadScreenFeedCaptureEngine";
import type { RefObject } from "react";

export function screenFeedPointerLoop(
  pointerRef: RefObject<ScreenFeedCursorEvent | null>,
  watchedRef: RefObject<boolean>,
  lastSentPointerRef: RefObject<ScreenFeedCursorEvent | null>,
  tabId: string,
  pointerTimerRef: RefObject<NodeJS.Timeout | null>
) {
  const sendPointerUpdate = () => {
    const cursor = pointerRef.current;
    if (
      !watchedRef.current ||
      document.visibilityState !== "visible" ||
      !cursor ||
      !cursorsDiffer(lastSentPointerRef.current, cursor)
    )
      return;
    if (sendScreenFeedControlMessage({ type: "screen-feed:cursor", tabId, cursor })) {
      lastSentPointerRef.current = cursor;
    }
  };
  const startPointerLoop = () => {
    if (pointerTimerRef.current || document.visibilityState !== "visible") return;
    sendPointerUpdate();
    pointerTimerRef.current = setInterval(sendPointerUpdate, POINTER_INTERVAL_MS);
  };
  const stopPointerLoop = () => {
    if (pointerTimerRef.current) clearInterval(pointerTimerRef.current);
    pointerTimerRef.current = null;
    lastSentPointerRef.current = null;
  };
  return { sendPointerUpdate, startPointerLoop, stopPointerLoop };
}
