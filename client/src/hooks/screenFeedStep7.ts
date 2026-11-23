// Extracted from ./use-screen-feedUseScreenFeed.ts
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { ignoredForCapture } from "./loadScreenFeedCaptureEngine";
import { screenFeedStep2 } from "./screenFeedStep2";
import type { RefObject } from "react";
import type { screenFeedStep5 } from "./screenFeedStep5";

export function screenFeedStep7(
  {
    clickBuffer,
    trackedScrollElements,
  }: Pick<ReturnType<typeof screenFeedStep5>, "clickBuffer" | "trackedScrollElements">,
  watchedRef: RefObject<boolean>,
  pointerRef: RefObject<ScreenFeedCursorEvent | null>,
  lastInteractionAtRef: RefObject<number>,
  markDirty: (options?: { urgent?: boolean; minGapMs?: number }) => void
) {
  const step2Result = screenFeedStep2(watchedRef, pointerRef, lastInteractionAtRef, clickBuffer, markDirty);
  const { onPointerMove, onPointerLeave, noteInteraction, onClick } = step2Result;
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
