// Extracted from ./useRemoteMouseControllerOverlayStatePart2.ts
import { useCallback, useEffect } from "react";
import {
  RemoteControlRealtimeError,
  requestRemoteControlRealtime,
  subscribeRemoteControlRealtime,
  subscribeRemoteControlRealtimeReady,
} from "@/lib/remote-control-session-transport";
import {
  useRemoteMouseControllerOverlayStatePart1,
  type CommandResultView,
} from "./useRemoteMouseControllerOverlayStatePart1";

export function useRemoteMouseControllerOverlayStatePart3({
  controlEnabled,
  sessionId,
  setError,
  setLastResult,
  t,
}: Pick<
  Awaited<ReturnType<typeof useRemoteMouseControllerOverlayStatePart1>>,
  "controlEnabled" | "sessionId" | "setError" | "setLastResult" | "t"
>) {
  const getMouseErrorForReason = useCallback(
    (reason: string | null, status: string): string | null => {
      if (status === "executed") return null;
      if (reason === "protected-element") return t("That control is protected and cannot be activated remotely.");
      if (reason === "action-not-allowlisted")
        return t("This control isn't on the allowlist — it needs a data-remote-control-action from the registry.");
      if (reason === "frame-point-offscreen")
        return t("That part of the screen has scrolled out of view. Wait for a fresh frame and try again.");
      if (reason === "invalid-coordinates") return t("Click position is outside the screen image.");
      if (reason === "no-target") return t("No element at that position.");
      if (reason === "no-clickable-target") return t("No clickable control at that position.");
      if (reason === "click-failed") return t("Click failed to activate the control.");
      if (reason === "empty-scroll") return t("Empty scroll ignored.");
      if (reason === "command-timeout") return t("Command timed out — the employee tab didn't respond.");
      if (reason === "duplicate-command") return t("Duplicate command ignored.");
      if (reason) return t(`Action ${status}: ${reason}`);
      return t(
        status === "blocked" ? "That control is protected and cannot be activated remotely." : "Action ignored."
      );
    },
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
