// Extracted from ./use-screen-feedUseScreenFeed.ts
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { normalizeScreenFeedPoint } from "./screen-feed-viewing-quality";
import { trimLabel, type ClickEvent } from "./loadScreenFeedCaptureEngine";
import type { RefObject } from "react";

export function screenFeedPointerHandlers(
  watchedRef: RefObject<boolean>,
  pointerRef: RefObject<ScreenFeedCursorEvent | null>,
  lastInteractionAtRef: RefObject<number>,
  clickBuffer: ClickEvent[],
  markDirty: (options?: { urgent?: boolean; minGapMs?: number }) => void
) {
  const onPointerMove = (event: PointerEvent) => {
    if (!watchedRef.current) return;
    const point = normalizeScreenFeedPoint(event.clientX, event.clientY, window.innerWidth, window.innerHeight);
    pointerRef.current = { ...point, visible: true, ts: Date.now() };
  };
  const onPointerLeave = () => {
    if (!watchedRef.current) return;
    const previous = pointerRef.current ?? { x: 0, y: 0, visible: false, ts: Date.now() };
    pointerRef.current = { ...previous, visible: false, ts: Date.now() };
  };
  const noteInteraction = () => {
    lastInteractionAtRef.current = Date.now();
  };
  const onClick = (event: MouseEvent) => {
    if (!watchedRef.current) return;
    const target =
      event.target instanceof HTMLElement
        ? event.target
        : event.target instanceof Element
          ? event.target.parentElement
          : null;
    if (!target || target.closest("[data-screenfeed-ignore='true']")) return;
    noteInteraction();
    const point = normalizeScreenFeedPoint(event.clientX, event.clientY, window.innerWidth, window.innerHeight);
    clickBuffer.push({ ...point, label: trimLabel(target), ts: Date.now() });
    if (clickBuffer.length > 50) clickBuffer.shift();
    markDirty();
  };
  return { onPointerMove, onPointerLeave, noteInteraction, onClick };
}
