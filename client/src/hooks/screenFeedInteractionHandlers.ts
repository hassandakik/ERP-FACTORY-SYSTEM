// Extracted from ./use-screen-feedUseScreenFeed.ts
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { ignoredForCapture } from "./loadScreenFeedCaptureEngine";
import { screenFeedPointerHandlers } from "./screenFeedPointerHandlers";
import type { RefObject } from "react";
import type { screenFeedCaptureTimer } from "./screenFeedCaptureTimer";

export function screenFeedInteractionHandlers(
  {
    clickBuffer,
    trackedScrollElements,
  }: Pick<ReturnType<typeof screenFeedCaptureTimer>, "clickBuffer" | "trackedScrollElements">,
  watchedRef: RefObject<boolean>,
  pointerRef: RefObject<ScreenFeedCursorEvent | null>,
  lastInteractionAtRef: RefObject<number>,
  markDirty: (options?: { urgent?: boolean; minGapMs?: number }) => void
) {
  const screenFeedPointerHandlersResult = screenFeedPointerHandlers(
    watchedRef,
    pointerRef,
    lastInteractionAtRef,
    clickBuffer,
    markDirty
  );
  const { onPointerMove, onPointerLeave, noteInteraction, onClick } = screenFeedPointerHandlersResult;
  const onInput = (event: Event) => {
    if (!watchedRef.current || ignoredForCapture(event.target as Node | null)) return;
    noteInteraction();
    markDirty();
  };
  const onScroll = (event: Event) => {
    if (!watchedRef.current || ignoredForCapture(event.target as Node | null)) return;
    noteInteraction();
    if (event.target instanceof HTMLElement) trackedScrollElements.add(event.target);
    markDirty();
  };
  return { onPointerMove, onPointerLeave, noteInteraction, onClick, onInput, onScroll };
}
