// Extracted from ./useRemoteKeyboardControlSession.ts
import { useCallback, type RefObject } from "react";
import { RemoteControllerRequestError, remoteControllerRequestJson } from "@/components/RemoteControllerSessionContext";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import {
  applyRemoteControlRateLimit,
  clearRemoteControlRateLimit,
  decideRemoteControlCommand,
  isRemoteControlRateLimitError,
  type RemoteControlRateGate,
  remoteControlSendDelayMs,
} from "@/hooks/remote-control-command-flow";
import { translateRemoteSupportPhase5Text } from "@/i18n/remoteSupportPhase5Translations";
import { RemoteControlRealtimeError, requestRemoteControlRealtime } from "@/lib/remote-control-session-transport";
import { MAX_TRANSIENT_RETRIES, type KeyboardPayload } from "./getKeyboardErrorForReason";

type Translate = (value: string) => string;

/** Keep the hidden capture field focused while keyboard control is active; returns the teardown. */
export function keepKeyboardCaptureFocused(
  input: HTMLInputElement,
  keyboardActive: boolean,
  sessionId: string | null,
  activeSessionIdRef: RefObject<string | null>
): () => void {
  input.focus({ preventScroll: true });
  const scheduleRefocus = () => {
    window.setTimeout(() => {
      if (document.activeElement !== input && keyboardActive && activeSessionIdRef.current === sessionId) {
        input.focus({ preventScroll: true });
      }
    }, 0);
  };
  const onBlur = () => scheduleRefocus();
  const onWindowFocus = () => scheduleRefocus();
  const onVisibility = () => {
    if (document.visibilityState === "visible") scheduleRefocus();
  };
  const onDocPointerDown = (event: Event) => {
    const targetElement = event.target as HTMLElement | null;
    if (targetElement && input.contains(targetElement)) return;
    if (targetElement?.closest("[data-testid='input-remote-keyboard-password']")) return;
    scheduleRefocus();
  };
  input.addEventListener("blur", onBlur);
  window.addEventListener("focus", onWindowFocus);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("pointerdown", onDocPointerDown, true);
  return () => {
    input.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", onWindowFocus);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("pointerdown", onDocPointerDown, true);
  };
}

interface KeyboardSendFailureContext {
  rateGateRef: RefObject<RemoteControlRateGate>;
  setPasswordOpen: (open: boolean) => void;
  refreshSession: () => Promise<unknown>;
  setError: (error: string | null) => void;
  t: Translate;
}

/**
 * Rate limits and a not-ready transport back off and retry; anything else is
 * shown (a missing keyboard authorization also reopens the password prompt).
 */
function handleKeyboardSendFailure(requestError: unknown, ctx: KeyboardSendFailureContext): "retry" | "stop" {
  const { rateGateRef, t } = ctx;
  if (requestError instanceof RemoteControlRealtimeError) {
    if (isRemoteControlRateLimitError(requestError)) {
      rateGateRef.current = applyRemoteControlRateLimit(rateGateRef.current, Date.now(), requestError.retryAfterMs);
      return "retry";
    }
    if (requestError.code === "TRANSPORT_NOT_READY" || requestError.code === "TRANSPORT_DISCONNECTED") {
      rateGateRef.current = applyRemoteControlRateLimit(rateGateRef.current, Date.now(), 350);
      return "retry";
    }
    if (requestError.status === 428 || requestError.code === "KEYBOARD_AUTHORIZATION_REQUIRED") {
      ctx.setPasswordOpen(true);
      void ctx.refreshSession().catch(() => undefined);
    }
  }
  ctx.setError(requestError instanceof Error ? t(requestError.message) : t("Keyboard command failed."));
  return "stop";
}

export interface RemoteKeyboardCommandOptions extends KeyboardSendFailureContext {
  activeSessionIdRef: RefObject<string | null>;
  commandTailRef: RefObject<Promise<void>>;
  keyboardActive: boolean;
  sessionId: string | null;
}

/** Keyboard commands are sent in order, with bounded retries for rate limits and reconnects. */
export function useRemoteKeyboardCommandQueue({
  activeSessionIdRef,
  commandTailRef,
  keyboardActive,
  rateGateRef,
  refreshSession,
  sessionId,
  setError,
  setPasswordOpen,
  t,
}: RemoteKeyboardCommandOptions) {
  const sendKeyboardCommand = useCallback(
    async (payload: KeyboardPayload, expectedSessionId: string) => {
      let attempts = 0;
      while (attempts < MAX_TRANSIENT_RETRIES && activeSessionIdRef.current === expectedSessionId) {
        const decision = decideRemoteControlCommand({ kind: "keyboard", gate: rateGateRef.current, now: Date.now() });
        if (decision === "defer") {
          const delay = remoteControlSendDelayMs(rateGateRef.current, Date.now());
          await new Promise((resolve) => window.setTimeout(resolve, delay));
          if (activeSessionIdRef.current !== expectedSessionId) return;
        }

        try {
          await requestRemoteControlRealtime({
            type: "remote-control:keyboard-command",
            sessionId: expectedSessionId,
            command: payload,
          });
          rateGateRef.current = clearRemoteControlRateLimit(rateGateRef.current);
          return;
        } catch (requestError) {
          if (activeSessionIdRef.current !== expectedSessionId) return;
          const outcome = handleKeyboardSendFailure(requestError, {
            rateGateRef,
            setPasswordOpen,
            refreshSession,
            setError,
            t,
          });
          if (outcome === "stop") return;
          attempts += 1;
        }
      }
    },
    [refreshSession, t, activeSessionIdRef, rateGateRef, setError, setPasswordOpen]
  );

  return useCallback(
    (payload: KeyboardPayload) => {
      if (!sessionId || !keyboardActive) return;
      const expectedSessionId = sessionId;
      commandTailRef.current = commandTailRef.current
        .catch(() => undefined)
        .then(() => sendKeyboardCommand(payload, expectedSessionId));
    },
    [keyboardActive, sendKeyboardCommand, sessionId, commandTailRef]
  );
}

export interface RemoteKeyboardAuthorizationOptions {
  busy: boolean;
  captureRef: RefObject<HTMLInputElement | null>;
  language: ApplicationLanguage;
  mouseActive: boolean;
  password: string;
  refreshSession: () => Promise<unknown>;
  sessionId: string | null;
  setBusy: (busy: boolean) => void;
  setError: (error: string | null) => void;
  setLastResult: (result: null) => void;
  setPassword: (password: string) => void;
  setPasswordOpen: (open: boolean) => void;
  t: Translate;
}

/** A server request for password confirmation opens the prompt; any other failure is shown. */
function reportKeyboardEnableError(
  requestError: unknown,
  setPasswordOpen: (open: boolean) => void,
  setError: (error: string | null) => void,
  t: Translate
) {
  if (
    requestError instanceof RemoteControllerRequestError &&
    (requestError.status === 428 || requestError.code === "PASSWORD_CONFIRMATION_REQUIRED")
  )
    setPasswordOpen(true);
  else setError(requestError instanceof Error ? t(requestError.message) : t("Unable to enable keyboard control."));
}

function keyboardAuthorizationUrl(sessionId: string, action: string) {
  return `/api/screen-feed/control/sessions/${encodeURIComponent(sessionId)}/${action}`;
}

/** Enable keyboard control (after mouse control, with password confirmation when asked). */
export function useRemoteKeyboardAuthorization({
  busy,
  captureRef,
  language,
  mouseActive,
  password,
  refreshSession,
  sessionId,
  setBusy,
  setError,
  setPassword,
  setPasswordOpen,
  t,
}: RemoteKeyboardAuthorizationOptions) {
  const requestKeyboardAuthorization = useCallback(async () => {
    if (!sessionId) return;
    await remoteControllerRequestJson(keyboardAuthorizationUrl(sessionId, "keyboard-authorization"), {
      method: "POST",
      body: JSON.stringify({}),
    });
    await refreshSession();
    setPasswordOpen(false);
    setPassword("");
    window.setTimeout(() => captureRef.current?.focus({ preventScroll: true }), 0);
  }, [refreshSession, sessionId, captureRef, setPassword, setPasswordOpen]);

  const enableKeyboard = useCallback(async () => {
    if (!sessionId || !mouseActive || busy) return;
    setBusy(true);
    setError(null);
    try {
      await requestKeyboardAuthorization();
    } catch (requestError) {
      reportKeyboardEnableError(requestError, setPasswordOpen, setError, t);
    } finally {
      setBusy(false);
    }
  }, [busy, mouseActive, requestKeyboardAuthorization, sessionId, t, setBusy, setError, setPasswordOpen]);

  const confirmPasswordAndEnable = useCallback(async () => {
    if (!password || !sessionId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await remoteControllerRequestJson("/api/auth/confirm-password", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      await requestKeyboardAuthorization();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? translateRemoteSupportPhase5Text(requestError.message, language)
          : translateRemoteSupportPhase5Text("Password confirmation failed.", language)
      );
    } finally {
      setBusy(false);
    }
  }, [busy, language, password, requestKeyboardAuthorization, sessionId, setBusy, setError]);

  return { enableKeyboard, confirmPasswordAndEnable };
}

/** Revoke keyboard control (mouse control stays as it is). */
export function useStopRemoteKeyboard({
  busy,
  refreshSession,
  sessionId,
  setBusy,
  setError,
  setLastResult,
  t,
}: RemoteKeyboardAuthorizationOptions) {
  return useCallback(async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await remoteControllerRequestJson(keyboardAuthorizationUrl(sessionId, "keyboard-authorization/revoke"), {
        method: "POST",
        body: JSON.stringify({}),
      });
      setLastResult(null);
      await refreshSession();
    } catch (requestError) {
      setError(requestError instanceof Error ? t(requestError.message) : t("Keyboard command failed."));
    } finally {
      setBusy(false);
    }
  }, [busy, refreshSession, sessionId, t, setBusy, setError, setLastResult]);
}
