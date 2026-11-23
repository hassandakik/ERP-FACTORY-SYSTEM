// Extracted from ./RemoteKeyboardControllerOverlayView.tsx
import { useCallback, useEffect, useRef, useState } from "react";
import {
  RemoteControllerRequestError,
  remoteControllerRequestJson,
  useRemoteControllerSession,
} from "@/components/RemoteControllerSessionContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import {
  applyRemoteControlRateLimit,
  clearRemoteControlRateLimit,
  createRemoteControlRateGate,
  decideRemoteControlCommand,
  isRemoteControlRateLimitError,
  type RemoteControlRateGate,
  remoteControlSendDelayMs,
} from "@/hooks/remote-control-command-flow";
import { translateRemoteSupportPhase5Text } from "@/i18n/remoteSupportMouseTranslations";
import { translateRemoteSupportPhase6Text } from "@/i18n/remoteSupportKeyboardTranslations";
import { RemoteControlRealtimeError, requestRemoteControlRealtime } from "@/lib/remote-control-session-transport";
import {
  MAX_TRANSIENT_RETRIES,
  authorizationIsFresh,
  type KeyboardPayload,
  type KeyboardResultView,
} from "./getKeyboardErrorForReason";

export function useRemoteKeyboardControllerOverlayPart1() {
  const { language } = useApplicationLanguage();
  const { target, session, portalHost, refreshSession } = useRemoteControllerSession();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<KeyboardResultView | null>(null);
  const captureRef = useRef<HTMLInputElement>(null);
  const commandTailRef = useRef<Promise<void>>(Promise.resolve());
  const activeSessionIdRef = useRef<string | null>(null);
  const textBufferRef = useRef("");
  const textTimerRef = useRef<number | null>(null);
  const isComposingRef = useRef(false);
  const rateGateRef = useRef<RemoteControlRateGate>(createRemoteControlRateGate());
  const t = useCallback((value: string) => translateRemoteSupportPhase6Text(value, language), [language]);

  const sessionId = session?.id ?? null;
  const mouseActive = !!session?.capabilities.mouse && authorizationIsFresh(session.mouseAuthorization?.expiresAt);
  const keyboardActive =
    !!session?.capabilities.keyboard && authorizationIsFresh(session.keyboardAuthorization?.expiresAt);

  useEffect(() => {
    activeSessionIdRef.current = sessionId;
    commandTailRef.current = Promise.resolve();
    rateGateRef.current = createRemoteControlRateGate();
    setError(null);
    setLastResult(null);
    setPasswordOpen(false);
    setPassword("");
    textBufferRef.current = "";
    if (textTimerRef.current !== null) window.clearTimeout(textTimerRef.current);
    textTimerRef.current = null;
  }, [sessionId]);

  useEffect(() => {
    if (!keyboardActive) return;
    const input = captureRef.current;
    if (!input) return;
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
  }, [keyboardActive, sessionId]);

  const requestKeyboardAuthorization = useCallback(async () => {
    if (!sessionId) return;
    await remoteControllerRequestJson(
      `/api/screen-feed/control/sessions/${encodeURIComponent(sessionId)}/keyboard-authorization`,
      { method: "POST", body: JSON.stringify({}) }
    );
    await refreshSession();
    setPasswordOpen(false);
    setPassword("");
    window.setTimeout(() => captureRef.current?.focus({ preventScroll: true }), 0);
  }, [refreshSession, sessionId]);

  const enableKeyboard = useCallback(async () => {
    if (!sessionId || !mouseActive || busy) return;
    setBusy(true);
    setError(null);
    try {
      await requestKeyboardAuthorization();
    } catch (requestError) {
      if (
        requestError instanceof RemoteControllerRequestError &&
        (requestError.status === 428 || requestError.code === "PASSWORD_CONFIRMATION_REQUIRED")
      )
        setPasswordOpen(true);
      else setError(requestError instanceof Error ? t(requestError.message) : t("Unable to enable keyboard control."));
    } finally {
      setBusy(false);
    }
  }, [busy, mouseActive, requestKeyboardAuthorization, sessionId, t]);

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
  }, [busy, language, password, requestKeyboardAuthorization, sessionId]);

  const stopKeyboard = useCallback(async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await remoteControllerRequestJson(
        `/api/screen-feed/control/sessions/${encodeURIComponent(sessionId)}/keyboard-authorization/revoke`,
        { method: "POST", body: JSON.stringify({}) }
      );
      setLastResult(null);
      await refreshSession();
    } catch (requestError) {
      setError(requestError instanceof Error ? t(requestError.message) : t("Keyboard command failed."));
    } finally {
      setBusy(false);
    }
  }, [busy, refreshSession, sessionId, t]);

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
          if (requestError instanceof RemoteControlRealtimeError) {
            if (isRemoteControlRateLimitError(requestError)) {
              rateGateRef.current = applyRemoteControlRateLimit(
                rateGateRef.current,
                Date.now(),
                requestError.retryAfterMs
              );
              attempts += 1;
              continue;
            }
            if (requestError.code === "TRANSPORT_NOT_READY" || requestError.code === "TRANSPORT_DISCONNECTED") {
              rateGateRef.current = applyRemoteControlRateLimit(rateGateRef.current, Date.now(), 350);
              attempts += 1;
              continue;
            }
            if (requestError.status === 428 || requestError.code === "KEYBOARD_AUTHORIZATION_REQUIRED") {
              setPasswordOpen(true);
              void refreshSession().catch(() => undefined);
            }
          }
          setError(requestError instanceof Error ? t(requestError.message) : t("Keyboard command failed."));
          return;
        }
      }
    },
    [refreshSession, t]
  );

  const enqueueCommand = useCallback(
    (payload: KeyboardPayload) => {
      if (!sessionId || !keyboardActive) return;
      const expectedSessionId = sessionId;
      commandTailRef.current = commandTailRef.current
        .catch(() => undefined)
        .then(() => sendKeyboardCommand(payload, expectedSessionId));
    },
    [keyboardActive, sendKeyboardCommand, sessionId]
  );
  return {
    language,
    target,
    session,
    portalHost,
    passwordOpen,
    password,
    setPassword,
    busy,
    error,
    setError,
    lastResult,
    setLastResult,
    captureRef,
    textBufferRef,
    textTimerRef,
    isComposingRef,
    t,
    sessionId,
    mouseActive,
    keyboardActive,
    enableKeyboard,
    confirmPasswordAndEnable,
    stopKeyboard,
    enqueueCommand,
  };
}
