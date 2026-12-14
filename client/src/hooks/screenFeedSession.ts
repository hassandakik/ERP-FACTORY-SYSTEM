// Extracted from ./use-screen-feed-state.ts
import { getRemoteSupportTabId } from "./use-remote-control-session";
import { screenFeedPointerLoop } from "./screenFeedPointerLoop";
import { removeScreenFeedListeners, screenFeedLifecycleControls } from "./screenFeedLifecycleControls";
import { screenFeedCaptureTimer } from "./screenFeedCaptureTimer";
import { screenFeedCaptureCycle } from "./screenFeedCaptureCycle";
import { screenFeedInteractionHandlers } from "./screenFeedInteractionHandlers";
import { screenFeedMutationObserver } from "./screenFeedMutationObserver";
import {
  markScreenFeedDirty,
  type MarkScreenFeedDirtyOptions,
  type ScreenFeedCaptureContext,
  type ScreenFeedSession,
} from "./screenFeedCaptureScheduling";
import type { ScreenFeedRefs } from "./screenFeedRefs";

/** Resizes and navigations invalidate the last frame; navigation captures urgently. */
function screenFeedNavigationHandlers(
  { watchedRef, lastSignatureRef }: Pick<ScreenFeedRefs, "watchedRef" | "lastSignatureRef">,
  session: ScreenFeedSession,
  noteInteraction: () => void,
  markDirty: (options?: MarkScreenFeedDirtyOptions) => void
) {
  const onResize = () => {
    if (!watchedRef.current) return;
    noteInteraction();
    lastSignatureRef.current = null;
    markDirty();
  };
  const onNavigation = () => {
    if (!watchedRef.current) return;
    noteInteraction();
    session.lastObservedHref = window.location.href;
    lastSignatureRef.current = null;
    markDirty({ urgent: true });
  };
  return { onResize, onNavigation };
}

/** Wire this tab's screen feed (transport, capture scheduling, listeners); returns the teardown. */
export function startScreenFeedSession(refs: ScreenFeedRefs): () => void {
  const { busyRef, watchedRef, captureTimerRef, captureDueAtRef, pointerTimerRef, pointerRef } = refs;
  const { lastSentPointerRef, lastInteractionAtRef } = refs;
  busyRef.current = false;
  const tabId = getRemoteSupportTabId();
  if (!tabId)
    return () => {
      // No remote-support tab id: nothing was started, so there is nothing to tear down.
    };
  const session: ScreenFeedSession = { disposed: false, lastObservedHref: window.location.href };
  const { clickBuffer, trackedScrollElements, clearCaptureTimer } = screenFeedCaptureTimer(
    captureTimerRef,
    captureDueAtRef
  );
  const { completeCaptureCycle } = screenFeedCaptureCycle(refs);
  const capture: ScreenFeedCaptureContext = {
    refs,
    session,
    tabId,
    clickBuffer,
    trackedScrollElements,
    clearCaptureTimer,
    completeCaptureCycle,
  };
  const markDirty = (options?: MarkScreenFeedDirtyOptions) => markScreenFeedDirty(capture, options);

  const { onPointerMove, onPointerLeave, noteInteraction, onClick, onInput, onScroll } = screenFeedInteractionHandlers(
    { clickBuffer, trackedScrollElements },
    watchedRef,
    pointerRef,
    lastInteractionAtRef,
    markDirty
  );
  const { onResize, onNavigation } = screenFeedNavigationHandlers(refs, session, noteInteraction, markDirty);

  const { sendPointerUpdate, startPointerLoop, stopPointerLoop } = screenFeedPointerLoop(
    pointerRef,
    watchedRef,
    lastSentPointerRef,
    tabId,
    pointerTimerRef
  );
  const { startMutationObserver, stopMutationObserver } = screenFeedMutationObserver(
    watchedRef,
    lastInteractionAtRef,
    markDirty
  );

  const handlers = { onPointerMove, onPointerLeave, onClick, onInput, onScroll, onResize, onNavigation };
  const { stopCapturing, stopFallbackPolling, unsubscribeTransport, onVisibilityChange } = screenFeedLifecycleControls(
    { ...handlers, startPointerLoop, sendPointerUpdate },
    { clearCaptureTimer, stopPointerLoop, startMutationObserver, stopMutationObserver, markDirty },
    refs,
    { clickBuffer, trackedScrollElements },
    tabId
  );

  return () => {
    session.disposed = true;
    unsubscribeTransport();
    stopMutationObserver();
    stopFallbackPolling();
    watchedRef.current = false;
    stopCapturing();
    removeScreenFeedListeners(handlers, onVisibilityChange);
  };
}
