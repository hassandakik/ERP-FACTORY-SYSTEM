// Extracted from ./use-screen-feedUseScreenFeed.ts
import type { ScreenFeedCursorEvent } from "./screen-feed-capture-engine";
import { ACTIVE_CAPTURE_MIN_GAP_MS } from "./screen-feed-capture-policy";
import { sendScreenFeedControlMessage, subscribeScreenFeedTransportStatus } from "@/lib/screen-feed-binary-transport";
import { POLL_INTERVAL_MS, UNWATCHED_POLL_INTERVAL_MS, type ClickEvent } from "./loadScreenFeedCaptureEngine";
import type { RefObject } from "react";
import type { screenFeedPointerLoop } from "./screenFeedPointerLoop";
import type { screenFeedPointerHandlers } from "./screenFeedPointerHandlers";

export function screenFeedLifecycleControls(
  {
    startPointerLoop,
    sendPointerUpdate,
    onPointerMove,
    onPointerLeave,
    onClick,
  }: Pick<ReturnType<typeof screenFeedPointerLoop>, "startPointerLoop" | "sendPointerUpdate"> &
    Pick<ReturnType<typeof screenFeedPointerHandlers>, "onPointerMove" | "onPointerLeave" | "onClick">,
  clearCaptureTimer: () => void,
  stopPointerLoop: () => void,
  stopMutationObserver: () => void,
  lastSignatureRef: RefObject<string | null>,
  lastUploadedClickTsRef: RefObject<number>,
  lastCaptureAtRef: RefObject<number>,
  lastInteractionAtRef: RefObject<number>,
  lastCaptureDurationRef: RefObject<number>,
  consecutiveFailuresRef: RefObject<number>,
  dirtyRef: RefObject<boolean>,
  dirtySinceRef: RefObject<number>,
  pendingMinGapRef: RefObject<number>,
  clickBuffer: ClickEvent[],
  trackedScrollElements: Set<HTMLElement>,
  pointerRef: RefObject<ScreenFeedCursorEvent | null>,
  watchedRef: RefObject<boolean>,
  fastModeRef: RefObject<boolean>,
  startMutationObserver: () => void,
  markDirty: (options?: { urgent?: boolean; minGapMs?: number }) => void,
  tabId: string,
  onInput: (event: Event) => void,
  onScroll: (event: Event) => void,
  onResize: () => void,
  onNavigation: () => void
) {
  const stopCapturing = () => {
    clearCaptureTimer();
    stopPointerLoop();
    stopMutationObserver();
    lastSignatureRef.current = null;
    lastUploadedClickTsRef.current = 0;
    lastCaptureAtRef.current = 0;
    lastInteractionAtRef.current = 0;
    lastCaptureDurationRef.current = 0;
    consecutiveFailuresRef.current = 0;
    dirtyRef.current = false;
    dirtySinceRef.current = 0;
    pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
    clickBuffer.length = 0;
    trackedScrollElements.clear();
    pointerRef.current = null;
  };

  const applyWatchStatus = (watched: boolean, fast: boolean) => {
    const wasWatched = watchedRef.current;
    const modeChanged = fastModeRef.current !== fast;
    fastModeRef.current = fast;
    if (watched) {
      watchedRef.current = true;
      startMutationObserver();
      startPointerLoop();
      if (!wasWatched || modeChanged) {
        lastSignatureRef.current = null;
        markDirty({ urgent: true });
      }
    } else if (wasWatched) {
      watchedRef.current = false;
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
    const desiredInterval = watchedRef.current ? POLL_INTERVAL_MS : UNWATCHED_POLL_INTERVAL_MS;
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
    if (watchedRef.current) {
      startMutationObserver();
      startPointerLoop();
      lastSignatureRef.current = null;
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
