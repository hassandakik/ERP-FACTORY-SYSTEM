// Extracted from ./RemoteMouseControllerOverlay.tsx to keep that module under the source-size cap.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRemoteControllerSession } from "@/components/RemoteControllerSessionContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { createRemoteControlRateGate, type RemoteControlRateGate } from "@/hooks/remote-control-command-flow";
import type { RemoteMouseCommandType, RemoteMouseFrameViewport } from "@/hooks/remote-mouse-control-policy";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { translateRemoteSupportPhase5Text } from "@/i18n/remoteSupportPhase5Translations";
import { useRemoteCombinedAuthorization, useRemoteMouseAuthorization } from "./useRemoteMouseAuthorization";

export interface CommandResultView {
  commandId: string;
  sessionId: string;
  status: "executed" | "blocked" | "ignored";
  reason: string | null;
  completedAt: string;
}

export interface MouseCommandPayload {
  type: RemoteMouseCommandType;
  x: number;
  y: number;
  deltaX?: number;
  deltaY?: number;
  frameViewport?: RemoteMouseFrameViewport;
}

export const POINTER_COALESCE_MS = 125;

export const SCROLL_COALESCE_MS = 100;

function authorizationIsFresh(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) return false;
  const value = new Date(expiresAt).getTime();
  return Number.isFinite(value) && value > Date.now();
}

/** The overlay's local state; everything queued for the previous session is dropped when the session changes. */
function useRemoteMouseControlState(language: ApplicationLanguage, sessionId: string | null) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CommandResultView | null>(null);
  const commandTailRef = useRef<Promise<void>>(Promise.resolve());
  const activeSessionIdRef = useRef<string | null>(null);
  const pointerLatestRef = useRef<{ x: number; y: number } | null>(null);
  const pointerTimerRef = useRef<number | null>(null);
  const pointerQueueActiveRef = useRef(false);
  const pointerQueueSessionRef = useRef<string | null>(null);
  const schedulePointerDrainRef = useRef<() => void>(() => undefined);
  const scrollPendingRef = useRef<{ x: number; y: number; deltaX: number; deltaY: number } | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const rateGateRef = useRef<RemoteControlRateGate>(createRemoteControlRateGate());
  const t = useCallback((value: string) => translateRemoteSupportPhase5Text(value, language), [language]);
  const [screenImage, setScreenImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    activeSessionIdRef.current = sessionId;
    commandTailRef.current = Promise.resolve();
    rateGateRef.current = createRemoteControlRateGate();
    pointerQueueActiveRef.current = false;
    pointerQueueSessionRef.current = null;
    setError(null);
    setLastResult(null);
    setPasswordOpen(false);
    setPassword("");
    pointerLatestRef.current = null;
    scrollPendingRef.current = null;
    if (pointerTimerRef.current !== null) window.clearTimeout(pointerTimerRef.current);
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    pointerTimerRef.current = null;
    scrollTimerRef.current = null;
  }, [sessionId]);

  return {
    activeSessionIdRef,
    busy,
    commandTailRef,
    error,
    lastResult,
    password,
    passwordOpen,
    pointerLatestRef,
    pointerQueueActiveRef,
    pointerQueueSessionRef,
    pointerTimerRef,
    rateGateRef,
    schedulePointerDrainRef,
    screenImage,
    scrollPendingRef,
    scrollTimerRef,
    setBusy,
    setError,
    setLastResult,
    setPassword,
    setPasswordOpen,
    setScreenImage,
    t,
  };
}

export function useRemoteMouseControlSession() {
  const { language } = useApplicationLanguage();
  const { target, session, portalHost, refreshSession } = useRemoteControllerSession();
  const sessionId = session?.id ?? null;
  const state = useRemoteMouseControlState(language, sessionId);

  const sessionTargetUserId = session?.targetUserId ?? null;
  const authorized = authorizationIsFresh(session?.mouseAuthorization?.expiresAt);
  const controlEnabled = !!sessionId && !!session?.capabilities.mouse && authorized;
  const keyboardActive =
    !!session?.capabilities.keyboard && authorizationIsFresh(session.keyboardAuthorization?.expiresAt);
  const combinedEnabled = controlEnabled && keyboardActive;

  const authorizationOptions = { ...state, controlEnabled, keyboardActive, refreshSession, sessionId };
  const mouseActions = useRemoteMouseAuthorization(authorizationOptions);
  const combinedActions = useRemoteCombinedAuthorization(authorizationOptions);
  return {
    ...state,
    ...mouseActions,
    ...combinedActions,
    combinedEnabled,
    controlEnabled,
    keyboardActive,
    language,
    portalHost,
    refreshSession,
    session,
    sessionId,
    sessionTargetUserId,
    target,
  };
}
