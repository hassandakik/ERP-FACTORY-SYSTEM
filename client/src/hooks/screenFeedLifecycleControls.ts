// Extracted from ./use-screen-feed-state.ts
import { ACTIVE_CAPTURE_MIN_GAP_MS } from "./screen-feed-capture-policy";
import { sendScreenFeedControlMessage, subscribeScreenFeedTransportStatus } from "@/lib/screen-feed-binary-transport";
import { POLL_INTERVAL_MS, UNWATCHED_POLL_INTERVAL_MS, type ClickEvent } from "./loadScreenFeedCaptureEngine";
import type { screenFeedPointerLoop } from "./screenFeedPointerLoop";
import type { screenFeedPointerHandlers } from "./screenFeedPointerHandlers";
import type { MarkScreenFeedDirtyOptions } from "./screenFeedCaptureScheduling";
import type { ScreenFeedRefs } from "./screenFeedRefs";

type ScreenFeedLifecycleHandlers = Pick<
  ReturnType<typeof screenFeedPointerLoop>,
  "startPointerLoop" | "sendPointerUpdate"
> &
  Pick<ReturnType<typeof screenFeedPointerHandlers>, "onPointerMove" | "onPointerLeave" | "onClick"> & {
    onInput: (event: Event) => void;
    onScroll: (event: Event) => void;
    onResize: () => void;
    onNavigation: () => void;
  };

interface ScreenFeedLifecycleControlHooks {
  clearCaptureTimer: () => void;
  stopPointerLoop: () => void;
  startMutationObserver: () => void;
  stopMutationObserver: () => void;
  markDirty: (options?: MarkScreenFeedDirtyOptions) => void;
}

export function screenFeedLifecycleControls(
  {
    startPointerLoop,
    sendPointerUpdate,
    onPointerMove,
    onPointerLeave,
    onClick,
    onInput,
    onScroll,
    onResize,
    onNavigation,
  }: ScreenFeedLifecycleHandlers,
  {
    clearCaptureTimer,
    stopPointerLoop,
    startMutationObserver,
    stopMutationObserver,
    markDirty,
  }: ScreenFeedLifecycleControlHooks,
  refs: ScreenFeedRefs,
  { clickBuffer, trackedScrollElements }: { clickBuffer: ClickEvent[]; trackedScrollElements: Set<HTMLElement> },
  tabId: string
) {
  const stopCapturing = () => {
    clearCaptureTimer();
    stopPointerLoop();
    stopMutationObserver();
    refs.lastSignatureRef.current = null;
    refs.lastUploadedClickTsRef.current = 0;
    refs.lastCaptureAtRef.current = 0;
    refs.lastInteractionAtRef.current = 0;
    refs.lastCaptureDurationRef.current = 0;
    refs.consecutiveFailuresRef.current = 0;
    refs.dirtyRef.current = false;
    refs.dirtySinceRef.current = 0;
    refs.pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
    clickBuffer.length = 0;
    trackedScrollElements.clear();
    refs.pointerRef.current = null;
  };

  const applyWatchStatus = (watched: boolean, fast: boolean) => {
    const wasWatched = refs.watchedRef.current;
    const modeChanged = refs.fastModeRef.current !== fast;
    refs.fastModeRef.current = fast;
    if (watched) {
      refs.watchedRef.current = true;
      startMutationObserver();
      startPointerLoop();
      if (!wasWatched || modeChanged) {
        refs.lastSignatureRef.current = null;
        markDirty({ urgent: true });
      }
    } else if (wasWatched) {
      refs.watchedRef.current = false;
      stopCapturing();
    }
  };

  const pollWatcherStatus = async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const response = await fetch(`/api/screen-feed/being-watched?tabId=${encodeURIComponent(tabId)}`, {
        credentials: "include",
      });
      if (!response.ok) return applyWatchStatus(false, false);
      const data = await response.json();
      applyWatchStatus(Boolean(data?.watched), Boolean(data?.fast));
    } catch {
      applyWatchStatus(false, false);
    }
  };

  let pollId: ReturnType<typeof setInterval> | null = null;
  let pollIntervalMs = 0;
  const stopFallbackPolling = () => {
    if (pollId) clearInterval(pollId);
    pollId = null;
    pollIntervalMs = 0;
  };
  const startFallbackPolling = () => {
    const desiredInterval = refs.watchedRef.current ? POLL_INTERVAL_MS : UNWATCHED_POLL_INTERVAL_MS;
    if (pollId && pollIntervalMs === desiredInterval) return;
    const firstRun = !pollId;
    if (pollId) clearInterval(pollId);
    pollIntervalMs = desiredInterval;
    if (firstRun) void pollWatcherStatus();
    pollId = setInterval(() => {
      void pollWatcherStatus();
      startFallbackPolling();
    }, desiredInterval);
  };

  const bindProducer = () => {
    if (!sendScreenFeedControlMessage({ type: "screen-feed:producer-bind", tabId })) startFallbackPolling();
  };
  const unsubscribeTransport = subscribeScreenFeedTransportStatus((message) => {
    if (message.type === "screen-feed-transport-ready") {
      stopFallbackPolling();
      bindProducer();
      return;
    }
    if (message.type === "screen-feed:producer-bound") {
      stopFallbackPolling();
      return;
    }
    if (message.type === "screen-feed:status") {
      applyWatchStatus(Boolean(message.watched), Boolean(message.fast));
      return;
    }
    if (message.type === "screen-feed-transport-disconnected") startFallbackPolling();
  });
  // Recovery only. In the normal path the socket readiness event immediately
  // stops this before the first interval fires.
  startFallbackPolling();

  const onVisibilityChange = () => {
    if (document.visibilityState !== "visible") {
      clearCaptureTimer();
      stopPointerLoop();
      stopMutationObserver();
      return;
    }
    bindProducer();
    if (refs.watchedRef.current) {
      startMutationObserver();
      startPointerLoop();
      refs.lastSignatureRef.current = null;
      markDirty({ urgent: true });
      sendPointerUpdate();
    }
    if (pollId) void pollWatcherStatus();
  };

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave, { passive: true });
  window.addEventListener("click", onClick, { capture: true });
  document.addEventListener("input", onInput, { capture: true });
  document.addEventListener("change", onInput, { capture: true });
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("popstate", onNavigation);
  window.addEventListener("hashchange", onNavigation);
  document.addEventListener("visibilitychange", onVisibilityChange);
  return { stopCapturing, stopFallbackPolling, unsubscribeTransport, onVisibilityChange };
}

/** Undo every listener `screenFeedLifecycleControls` added. */
export function removeScreenFeedListeners(
  {
    onPointerMove,
    onPointerLeave,
    onClick,
    onInput,
    onScroll,
    onResize,
    onNavigation,
  }: Omit<ScreenFeedLifecycleHandlers, "startPointerLoop" | "sendPointerUpdate">,
  onVisibilityChange: () => void
) {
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
}
