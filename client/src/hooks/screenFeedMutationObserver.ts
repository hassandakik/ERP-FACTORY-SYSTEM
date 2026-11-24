// Extracted from ./use-screen-feed-state.ts
import type { RefObject } from "react";
import { ACTIVE_CAPTURE_MIN_GAP_MS } from "./screen-feed-capture-policy";
import {
  BACKGROUND_MUTATION_MIN_GAP_MS,
  CAPTURE_MUTATION_ATTRIBUTE_FILTER,
  INTERACTION_ACTIVE_WINDOW_MS,
  mutationHasVisibleChange,
} from "./loadScreenFeedCaptureEngine";
import type { MarkScreenFeedDirtyOptions } from "./screenFeedCaptureScheduling";

/** Marks the feed dirty on visible DOM changes while watched; recent interaction keeps the active gap. */
export function screenFeedMutationObserver(
  watchedRef: RefObject<boolean>,
  lastInteractionAtRef: RefObject<number>,
  markDirty: (options?: MarkScreenFeedDirtyOptions) => void
) {
  let mutationObserver: MutationObserver | null = null;
  const stopMutationObserver = () => {
    mutationObserver?.disconnect();
    mutationObserver = null;
  };
  const startMutationObserver = () => {
    if (mutationObserver || !watchedRef.current || document.visibilityState !== "visible") return;
    mutationObserver = new MutationObserver((records) => {
      if (!watchedRef.current || !mutationHasVisibleChange(records)) return;
      const recentlyInteractive = Date.now() - lastInteractionAtRef.current <= INTERACTION_ACTIVE_WINDOW_MS;
      markDirty({ minGapMs: recentlyInteractive ? ACTIVE_CAPTURE_MIN_GAP_MS : BACKGROUND_MUTATION_MIN_GAP_MS });
    });
    mutationObserver.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: CAPTURE_MUTATION_ATTRIBUTE_FILTER,
    });
  };
  return { startMutationObserver, stopMutationObserver };
}
