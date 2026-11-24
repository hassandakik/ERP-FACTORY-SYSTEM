// Extracted from ./use-screen-feed.ts to keep that module under the source-size cap.
import { useEffect, useRef } from "react";
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { getRemoteSupportTabId } from "./use-remote-control-session";
import {
  ACTIVE_CAPTURE_MIN_GAP_MS,
  adaptiveCaptureGapMs,
  DIRTY_SETTLE_MS,
  failedCaptureBackoffMs,
  IDLE_REFRESH_MS,
  MAX_DIRTY_LATENCY_MS,
} from "./screen-feed-capture-policy";
import {
  BACKGROUND_MUTATION_MIN_GAP_MS,
  CAPTURE_MUTATION_ATTRIBUTE_FILTER,
  INTERACTION_ACTIVE_WINDOW_MS,
  compactFailureReason,
  loadScreenFeedCaptureEngine,
  mutationHasVisibleChange,
  reportCaptureFailure,
  scheduleCaptureWork,
} from "./loadScreenFeedCaptureEngine";
import { screenFeedPointerLoop } from "./screenFeedPointerLoop";
import { screenFeedLifecycleControls } from "./screenFeedLifecycleControls";
import { screenFeedCaptureTimer } from "./screenFeedCaptureTimer";
import { screenFeedCaptureCompletion } from "./screenFeedCaptureCompletion";
import { screenFeedInteractionHandlers } from "./screenFeedInteractionHandlers";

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

  useEffect(() => {
    busyRef.current = false;
    const tabId = getRemoteSupportTabId();
    let disposed = false;
    let lastObservedHref = window.location.href;
    let mutationObserver: MutationObserver | null = null;
    const screenFeedCaptureTimerResult = screenFeedCaptureTimer(captureTimerRef, captureDueAtRef);
    const { clickBuffer, trackedScrollElements, clearCaptureTimer } = screenFeedCaptureTimerResult;

    function scheduleAt(dueAt: number) {
      if (!watchedRef.current || document.visibilityState !== "visible" || disposed || busyRef.current) return;
      if (captureTimerRef.current && captureDueAtRef.current > 0 && captureDueAtRef.current <= dueAt) return;
      clearCaptureTimer();
      captureDueAtRef.current = dueAt;
      captureTimerRef.current = setTimeout(
        () => {
          captureTimerRef.current = null;
          captureDueAtRef.current = 0;
          runCaptureCycle();
        },
        Math.max(0, dueAt - Date.now())
      );
    }

    function effectiveMinGapMs() {
      return adaptiveCaptureGapMs(pendingMinGapRef.current, lastCaptureDurationRef.current);
    }

    function scheduleIdleRefresh() {
      if (!watchedRef.current || document.visibilityState !== "visible" || disposed || busyRef.current) return;
      scheduleAt((lastCaptureAtRef.current || Date.now()) + IDLE_REFRESH_MS);
    }

    function markDirty(options?: { urgent?: boolean; minGapMs?: number }) {
      const now = Date.now();
      let urgent = options?.urgent ?? false;
      if (window.location.href !== lastObservedHref) {
        lastObservedHref = window.location.href;
        lastSignatureRef.current = null;
        urgent = true;
      }
      const requestedMinGap = options?.minGapMs ?? ACTIVE_CAPTURE_MIN_GAP_MS;
      if (!dirtyRef.current) {
        dirtySinceRef.current = now;
        pendingMinGapRef.current = requestedMinGap;
      } else {
        pendingMinGapRef.current = Math.min(pendingMinGapRef.current, requestedMinGap);
      }
      dirtyRef.current = true;
      if (!watchedRef.current || document.visibilityState !== "visible" || busyRef.current || disposed) return;
      const settleAt = urgent ? now : now + DIRTY_SETTLE_MS;
      const minGapAt = lastCaptureAtRef.current + effectiveMinGapMs();
      const maxLatencyAt = (dirtySinceRef.current || now) + MAX_DIRTY_LATENCY_MS;
      scheduleAt(Math.max(minGapAt, Math.min(settleAt, maxLatencyAt)));
    }

    const screenFeedCaptureCompletionResult = screenFeedCaptureCompletion(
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
    const { completeCaptureCycle } = screenFeedCaptureCompletionResult;

    function finishSchedulingAfterCapture(failed: boolean) {
      if (!watchedRef.current || document.visibilityState !== "visible" || disposed) return;
      if (failed) {
        scheduleAt(
          Math.max(
            lastCaptureAtRef.current + effectiveMinGapMs(),
            Date.now() + failedCaptureBackoffMs(consecutiveFailuresRef.current)
          )
        );
      } else if (dirtyRef.current) markDirty({ minGapMs: pendingMinGapRef.current });
      else scheduleIdleRefresh();
    }

    function runCaptureCycle() {
      if (!watchedRef.current || busyRef.current || disposed || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (!dirtyRef.current && lastCaptureAtRef.current && now - lastCaptureAtRef.current < IDLE_REFRESH_MS) {
        scheduleIdleRefresh();
        return;
      }
      const minGapAt = lastCaptureAtRef.current + effectiveMinGapMs();
      if (dirtyRef.current && lastCaptureAtRef.current && now < minGapAt) {
        scheduleAt(minGapAt);
        return;
      }

      busyRef.current = true;
      let failed = false;
      const interactive = dirtyRef.current;
      scheduleCaptureWork(() => {
        if (!watchedRef.current || document.visibilityState !== "visible" || disposed) {
          busyRef.current = false;
          if (watchedRef.current) markDirty({ urgent: true });
          return;
        }
        dirtyRef.current = false;
        dirtySinceRef.current = 0;
        pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
        const expectedPath = window.location.href;
        loadScreenFeedCaptureEngine()
          .then(({ captureAndUploadScreenFrame }) =>
            captureAndUploadScreenFrame({
              fast: fastModeRef.current,
              lastSignature: lastSignatureRef.current,
              lastUploadedClickTs: lastUploadedClickTsRef.current,
              cursor: pointerRef.current,
              expectedPath,
              clicks: clickBuffer,
              scrollElements: trackedScrollElements,
              shouldContinue: () => !disposed && watchedRef.current && document.visibilityState === "visible",
            })
          )
          .then((result) => {
            failed = result.failed;
            completeCaptureCycle(result);
            if (result.failed && watchedRef.current && document.visibilityState === "visible" && !disposed) {
              reportCaptureFailure(
                tabId,
                result.failureStage ?? "pipeline",
                result.failureReason ?? "Screen frame could not be produced or uploaded.",
                result.durationMs
              );
            }
          })
          .catch((error) => {
            failed = true;
            lastCaptureAtRef.current = Date.now();
            consecutiveFailuresRef.current += 1;
            if (!dirtyRef.current) {
              dirtySinceRef.current = Date.now();
              pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
            }
            dirtyRef.current = true;
            if (watchedRef.current && document.visibilityState === "visible" && !disposed) {
              reportCaptureFailure(tabId, "pipeline", compactFailureReason(error));
            }
          })
          .finally(() => {
            busyRef.current = false;
            finishSchedulingAfterCapture(failed);
          });
      }, interactive);
    }

    const screenFeedInteractionHandlersResult = screenFeedInteractionHandlers(
      { clickBuffer, trackedScrollElements },
      watchedRef,
      pointerRef,
      lastInteractionAtRef,
      markDirty
    );
    const { onPointerMove, onPointerLeave, noteInteraction, onClick, onInput, onScroll } =
      screenFeedInteractionHandlersResult;
    const onResize = () => {
      if (!watchedRef.current) return;
      noteInteraction();
      lastSignatureRef.current = null;
      markDirty();
    };
    const onNavigation = () => {
      if (!watchedRef.current) return;
      noteInteraction();
      lastObservedHref = window.location.href;
      lastSignatureRef.current = null;
      markDirty({ urgent: true });
    };

    const screenFeedPointerLoopResult = screenFeedPointerLoop(
      pointerRef,
      watchedRef,
      lastSentPointerRef,
      tabId,
      pointerTimerRef
    );
    const { sendPointerUpdate, startPointerLoop } = screenFeedPointerLoopResult;
    const stopPointerLoop = () => {
      if (pointerTimerRef.current) clearInterval(pointerTimerRef.current);
      pointerTimerRef.current = null;
      lastSentPointerRef.current = null;
    };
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

    const screenFeedLifecycleControlsResult = screenFeedLifecycleControls(
      { startPointerLoop, sendPointerUpdate, onPointerMove, onPointerLeave, onClick },
      clearCaptureTimer,
      stopPointerLoop,
      stopMutationObserver,
      lastSignatureRef,
      lastUploadedClickTsRef,
      lastCaptureAtRef,
      lastInteractionAtRef,
      lastCaptureDurationRef,
      consecutiveFailuresRef,
      dirtyRef,
      dirtySinceRef,
      pendingMinGapRef,
      clickBuffer,
      trackedScrollElements,
      pointerRef,
      watchedRef,
      fastModeRef,
      startMutationObserver,
      markDirty,
      tabId,
      onInput,
      onScroll,
      onResize,
      onNavigation
    );
    const { stopCapturing, stopFallbackPolling, unsubscribeTransport, onVisibilityChange } =
      screenFeedLifecycleControlsResult;

    return () => {
      disposed = true;
      unsubscribeTransport();
      stopMutationObserver();
      stopFallbackPolling();
      watchedRef.current = false;
      stopCapturing();
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("click", onClick, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("popstate", onNavigation);
      window.removeEventListener("hashchange", onNavigation);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);
}
