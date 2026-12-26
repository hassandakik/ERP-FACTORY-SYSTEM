// Extracted from ./RemoteKeyboardControllerOverlayView.tsx
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { useRemoteControllerSession } from "@/components/RemoteControllerSessionContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { createRemoteControlRateGate, type RemoteControlRateGate } from "@/hooks/remote-control-command-flow";
import { translateRemoteSupportPhase6Text } from "@/i18n/remoteSupportPhase6Translations";
import { authorizationIsFresh, type KeyboardResultView } from "./getKeyboardErrorForReason";
import {
  keepKeyboardCaptureFocused,
  useRemoteKeyboardAuthorization,
  useRemoteKeyboardCommandQueue,
  useStopRemoteKeyboard,
} from "./useRemoteKeyboardCommands";

/** The overlay's local state; queued text and commands are dropped when the session changes. */
function useRemoteKeyboardControlState(language: ApplicationLanguage, sessionId: string | null) {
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

  // Before the field can take a key: a later reset would drop what was already typed.
  useLayoutEffect(() => {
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

  return {
    passwordOpen,
    setPasswordOpen,
    password,
    setPassword,
    busy,
    setBusy,
    error,
    setError,
    lastResult,
    setLastResult,
    captureRef,
    commandTailRef,
    activeSessionIdRef,
    textBufferRef,
    textTimerRef,
    isComposingRef,
    rateGateRef,
    t,
  };
}

export function useRemoteKeyboardControlSession() {
  const { language } = useApplicationLanguage();
  const { target, session, portalHost, refreshSession } = useRemoteControllerSession();
  const sessionId = session?.id ?? null;
  const state = useRemoteKeyboardControlState(language, sessionId);
  const { captureRef, activeSessionIdRef } = state;
  const mouseActive = !!session?.capabilities.mouse && authorizationIsFresh(session.mouseAuthorization?.expiresAt);
  const keyboardActive =
    !!session?.capabilities.keyboard && authorizationIsFresh(session.keyboardAuthorization?.expiresAt);

  useEffect(() => {
    if (!keyboardActive) return;
    const input = captureRef.current;
    if (!input) return;
    return keepKeyboardCaptureFocused(input, keyboardActive, sessionId, activeSessionIdRef);
  }, [keyboardActive, sessionId, captureRef, activeSessionIdRef]);

  const options = { ...state, language, mouseActive, keyboardActive, refreshSession, sessionId };
  const { enableKeyboard, confirmPasswordAndEnable } = useRemoteKeyboardAuthorization(options);
  const stopKeyboard = useStopRemoteKeyboard(options);
  const enqueueCommand = useRemoteKeyboardCommandQueue(options);
  return {
    language,
    target,
    session,
    portalHost,
    passwordOpen: state.passwordOpen,
    password: state.password,
    setPassword: state.setPassword,
    busy: state.busy,
    error: state.error,
    setError: state.setError,
    lastResult: state.lastResult,
    setLastResult: state.setLastResult,
    captureRef,
    textBufferRef: state.textBufferRef,
    textTimerRef: state.textTimerRef,
    isComposingRef: state.isComposingRef,
    t: state.t,
    sessionId,
    mouseActive,
    keyboardActive,
    enableKeyboard,
    confirmPasswordAndEnable,
    stopKeyboard,
    enqueueCommand,
  };
}
