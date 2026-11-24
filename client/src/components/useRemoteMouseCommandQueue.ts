// Extracted from ./RemoteMouseControllerOverlay.tsx to keep that module under the source-size cap.
import { useCallback, useEffect } from "react";
import { remoteControllerRequestJson } from "@/components/RemoteControllerSessionContext";
import {
  RemoteControlRealtimeError,
  requestRemoteControlRealtime,
  subscribeRemoteControlRealtime,
  subscribeRemoteControlRealtimeReady,
} from "@/lib/remote-control-session-transport";
import { mouseErrorMessageForReason } from "./remoteMouseCommandErrors";
import { useRemoteMouseCommandSender, useRemotePointerDrain } from "./useRemoteMouseCommandSender";
import { useRemoteScreenImageInput, useRemoteScreenImageSync } from "./useRemoteScreenImageInput";
import { type CommandResultView, type useRemoteMouseControlSession } from "./useRemoteMouseControlSession";

type MouseSession = Awaited<ReturnType<typeof useRemoteMouseControlSession>>;

/** Revoke keyboard and mouse control together. */
function useStopCombinedControl({
  busy,
  controlEnabled,
  keyboardActive,
  refreshSession,
  sessionId,
  setBusy,
  setError,
  setLastResult,
  t,
}: Pick<
  MouseSession,
  | "busy"
  | "controlEnabled"
  | "keyboardActive"
  | "refreshSession"
  | "sessionId"
  | "setBusy"
  | "setError"
  | "setLastResult"
  | "t"
>) {
  return useCallback(async () => {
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
}

export function useRemoteMouseCommandQueue(
  session: Pick<
    MouseSession,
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
  >
) {
  const { scrollPendingRef, scrollTimerRef } = session;
  const stopCombined = useStopCombinedControl(session);
  const { sendCommandNow, enqueueOrderedCommand } = useRemoteMouseCommandSender(session);
  const { flushPointer } = useRemotePointerDrain({ ...session, sendCommandNow });

  const flushScroll = useCallback(() => {
    scrollTimerRef.current = null;
    const pending = scrollPendingRef.current;
    scrollPendingRef.current = null;
    if (pending && (pending.deltaX !== 0 || pending.deltaY !== 0))
      enqueueOrderedCommand({ type: "scroll", ...pending });
  }, [enqueueOrderedCommand, scrollPendingRef, scrollTimerRef]);

  useRemoteScreenImageSync(session);
  useRemoteScreenImageInput({ ...session, enqueueOrderedCommand, flushPointer, flushScroll });
  return { stopCombined };
}

export function useRemoteMouseResultSubscription({
  controlEnabled,
  sessionId,
  setError,
  setLastResult,
  t,
}: Pick<
  Awaited<ReturnType<typeof useRemoteMouseControlSession>>,
  "controlEnabled" | "sessionId" | "setError" | "setLastResult" | "t"
>) {
  const getMouseErrorForReason = useCallback(
    (reason: string | null, status: string): string | null => mouseErrorMessageForReason(reason, status, t),
    [t]
  );

  useEffect(() => {
    if (!controlEnabled || !sessionId) return;
    let cancelled = false;
    const bind = () => {
      if (cancelled) return;
      void requestRemoteControlRealtime({ type: "remote-control:bind-mouse-controller", sessionId }).catch(
        (bindError) => {
          if (!cancelled && bindError instanceof RemoteControlRealtimeError && bindError.status > 0)
            setError(t(bindError.message));
        }
      );
    };
    const unsubscribeReady = subscribeRemoteControlRealtimeReady((ready) => {
      if (ready) bind();
    });
    const unsubscribeMessages = subscribeRemoteControlRealtime((message) => {
      if (message.type !== "remote-control:mouse-result") return;
      const result = message.result as CommandResultView | undefined;
      if (!result || result.sessionId !== sessionId) return;
      setLastResult(result);
      const text = getMouseErrorForReason(result.reason, result.status);
      if (text && result.status !== "executed") setError(text);
      else if (result.status === "executed") setError(null);
    });
    bind();
    return () => {
      cancelled = true;
      unsubscribeReady();
      unsubscribeMessages();
    };
  }, [controlEnabled, getMouseErrorForReason, sessionId, t, setError, setLastResult]);
  return {};
}
