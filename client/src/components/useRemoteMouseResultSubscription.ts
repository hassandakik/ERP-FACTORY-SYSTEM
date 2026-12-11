// Extracted from ./useRemoteMouseCommandQueue.ts
import { useCallback, useEffect } from "react";
import {
  RemoteControlRealtimeError,
  requestRemoteControlRealtime,
  subscribeRemoteControlRealtime,
  subscribeRemoteControlRealtimeReady,
} from "@/lib/remote-control-session-transport";
import { mouseErrorMessageForReason } from "./remoteMouseCommandErrors";
import { useRemoteMouseControlSession, type CommandResultView } from "./useRemoteMouseControlSession";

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
