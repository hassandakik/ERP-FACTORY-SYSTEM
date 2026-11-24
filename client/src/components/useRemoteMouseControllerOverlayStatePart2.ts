// Extracted from ./RemoteMouseControllerOverlay.tsx to keep that module under the source-size cap.
import { useCallback, useEffect } from "react";
import { remoteControllerRequestJson } from "@/components/RemoteControllerSessionContext";
import {
  applyRemoteControlRateLimit,
  clearRemoteControlRateLimit,
  decideRemoteControlCommand,
  isRemoteControlRateLimitError,
  remoteControlSendDelayMs,
} from "@/hooks/remote-control-command-flow";
import { parseFrameViewportFromDataset } from "@/hooks/remote-mouse-control-policy";
import { RemoteControlRealtimeError, requestRemoteControlRealtime } from "@/lib/remote-control-session-transport";
import {
  useRemoteMouseControllerOverlayStatePart1,
  type MouseCommandPayload,
} from "./useRemoteMouseControllerOverlayStatePart1";
import { useRemoteMouseControllerOverlayStatePart2Effects } from "./useRemoteMouseControllerOverlayStatePart2Effects";

export function useRemoteMouseControllerOverlayStatePart2({
  activeSessionIdRef,
  busy,
  commandTailRef,
  controlEnabled,
  keyboardActive,
  pointerLatestRef,
  pointerQueueActiveRef,
  pointerQueueSessionRef,
  pointerTimerRef,
  portalHost,
  rateGateRef,
  refreshSession,
  schedulePointerDrainRef,
  screenImage,
  scrollPendingRef,
  scrollTimerRef,
  sessionId,
  sessionTargetUserId,
  setBusy,
  setError,
  setLastResult,
  setPasswordOpen,
  setScreenImage,
  t,
}: Pick<
  Awaited<ReturnType<typeof useRemoteMouseControllerOverlayStatePart1>>,
  | "activeSessionIdRef"
  | "busy"
  | "commandTailRef"
  | "controlEnabled"
  | "keyboardActive"
  | "pointerLatestRef"
  | "pointerQueueActiveRef"
  | "pointerQueueSessionRef"
  | "pointerTimerRef"
  | "portalHost"
  | "rateGateRef"
  | "refreshSession"
  | "schedulePointerDrainRef"
  | "screenImage"
  | "scrollPendingRef"
  | "scrollTimerRef"
  | "sessionId"
  | "sessionTargetUserId"
  | "setBusy"
  | "setError"
  | "setLastResult"
  | "setPasswordOpen"
  | "setScreenImage"
  | "t"
>) {
  const stopCombined = useCallback(async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (keyboardActive) {
        await remoteControllerRequestJson(
          `/api/screen-feed/control/sessions/${encodeURIComponent(sessionId)}/keyboard-authorization/revoke`,
          { method: "POST", body: JSON.stringify({}) }
        );
      }
      if (controlEnabled) {
        await remoteControllerRequestJson(
          `/api/screen-feed/control/sessions/${encodeURIComponent(sessionId)}/mouse-authorization/revoke`,
          { method: "POST", body: JSON.stringify({}) }
        );
      }
      setLastResult(null);
      await refreshSession();
    } catch (requestError) {
      await refreshSession().catch(() => undefined);
      setError(requestError instanceof Error ? t(requestError.message) : t("Mouse command failed."));
    } finally {
      setBusy(false);
    }
  }, [busy, controlEnabled, keyboardActive, refreshSession, sessionId, t, setBusy, setError, setLastResult]);

  const sendCommandNow = useCallback(
    async (payload: MouseCommandPayload, expectedSessionId: string) => {
      if (activeSessionIdRef.current !== expectedSessionId) return;
      const decision = decideRemoteControlCommand({ kind: payload.type, gate: rateGateRef.current, now: Date.now() });
      if (decision === "supersede") return;
      if (decision === "defer") {
        const delay = remoteControlSendDelayMs(rateGateRef.current, Date.now());
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        if (activeSessionIdRef.current !== expectedSessionId) return;
      }

      try {
        await requestRemoteControlRealtime({
          type: "remote-control:mouse-command",
          sessionId: expectedSessionId,
          command: payload,
        });
        rateGateRef.current = clearRemoteControlRateLimit(rateGateRef.current);
      } catch (requestError) {
        if (activeSessionIdRef.current !== expectedSessionId) return;
        if (requestError instanceof RemoteControlRealtimeError) {
          if (isRemoteControlRateLimitError(requestError)) {
            rateGateRef.current = applyRemoteControlRateLimit(
              rateGateRef.current,
              Date.now(),
              requestError.retryAfterMs
            );
            return;
          }
          if (requestError.code === "TRANSPORT_NOT_READY" || requestError.code === "TRANSPORT_DISCONNECTED") {
            rateGateRef.current = applyRemoteControlRateLimit(rateGateRef.current, Date.now(), 300);
            return;
          }
          if (requestError.status === 428 || requestError.code === "MOUSE_AUTHORIZATION_REQUIRED") {
            setPasswordOpen(true);
            void refreshSession().catch(() => undefined);
          }
        }
        setError(requestError instanceof Error ? t(requestError.message) : t("Mouse command failed."));
      }
    },
    [refreshSession, t, activeSessionIdRef, rateGateRef, setError, setPasswordOpen]
  );

  const enqueueOrderedCommand = useCallback(
    (payload: MouseCommandPayload) => {
      if (!sessionId || !controlEnabled) return;
      const expectedSessionId = sessionId;
      const frameViewport = screenImage ? parseFrameViewportFromDataset(screenImage.dataset) : undefined;
      const command: MouseCommandPayload = frameViewport ? { ...payload, frameViewport } : payload;
      commandTailRef.current = commandTailRef.current
        .catch(() => undefined)
        .then(() => sendCommandNow(command, expectedSessionId));
    },
    [controlEnabled, screenImage, sendCommandNow, sessionId, commandTailRef]
  );

  const schedulePointerDrain = useCallback(() => {
    if (!sessionId || !controlEnabled || pointerQueueActiveRef.current || !pointerLatestRef.current) return;
    const expectedSessionId = sessionId;
    pointerQueueActiveRef.current = true;
    pointerQueueSessionRef.current = expectedSessionId;
    const nextTail = commandTailRef.current
      .catch(() => undefined)
      .then(async () => {
        if (activeSessionIdRef.current !== expectedSessionId) return;
        const point = pointerLatestRef.current;
        pointerLatestRef.current = null;
        if (point) await sendCommandNow({ type: "pointer-move", ...point }, expectedSessionId);
      });
    commandTailRef.current = nextTail;
    void nextTail.finally(() => {
      if (pointerQueueSessionRef.current !== expectedSessionId) return;
      pointerQueueActiveRef.current = false;
      pointerQueueSessionRef.current = null;
      if (pointerLatestRef.current && activeSessionIdRef.current === expectedSessionId)
        schedulePointerDrainRef.current();
    });
  }, [
    controlEnabled,
    sendCommandNow,
    sessionId,
    activeSessionIdRef,
    commandTailRef,
    pointerLatestRef,
    pointerQueueActiveRef,
    pointerQueueSessionRef,
    schedulePointerDrainRef,
  ]);

  useEffect(() => {
    schedulePointerDrainRef.current = schedulePointerDrain;
  }, [schedulePointerDrain, schedulePointerDrainRef]);

  const flushPointer = useCallback(() => {
    pointerTimerRef.current = null;
    schedulePointerDrain();
  }, [schedulePointerDrain, pointerTimerRef]);

  const flushScroll = useCallback(() => {
    scrollTimerRef.current = null;
    const pending = scrollPendingRef.current;
    scrollPendingRef.current = null;
    if (pending && (pending.deltaX !== 0 || pending.deltaY !== 0))
      enqueueOrderedCommand({ type: "scroll", ...pending });
  }, [enqueueOrderedCommand, scrollPendingRef, scrollTimerRef]);

  useRemoteMouseControllerOverlayStatePart2Effects({
    controlEnabled,
    enqueueOrderedCommand,
    flushPointer,
    flushScroll,
    pointerLatestRef,
    pointerTimerRef,
    portalHost,
    screenImage,
    scrollPendingRef,
    scrollTimerRef,
    sessionTargetUserId,
    setScreenImage,
  });
  return { stopCombined };
}

export { useRemoteMouseControllerOverlayStatePart3 } from "./useRemoteMouseControllerOverlayStatePart2Part3";
