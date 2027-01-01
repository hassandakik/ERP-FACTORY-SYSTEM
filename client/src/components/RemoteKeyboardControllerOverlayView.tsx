import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./RemoteKeyboardControllerOverlay.tsx to keep that module under the source-size cap.
import { useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import { translateRemoteSupportPhase5Text } from "@/i18n/remoteSupportPhase5Translations";
import {
  RemoteControlRealtimeError,
  requestRemoteControlRealtime,
  subscribeRemoteControlRealtime,
  subscribeRemoteControlRealtimeReady,
} from "@/lib/remote-control-session-transport";
import {
  MAX_TEXT_BATCH_CODE_POINTS,
  TEXT_BATCH_DELAY_MS,
  getKeyboardErrorForReason,
  type KeyboardResultView,
} from "./getKeyboardErrorForReason";
import { RemoteKeyboardCaptureField } from "./RemoteKeyboardCaptureField";
import { RemoteKeyboardSessionHeader } from "./RemoteKeyboardSessionHeader";
import { RemoteKeyboardPasswordForm } from "./RemoteKeyboardPasswordForm";
import { useRemoteKeyboardControlSession } from "./useRemoteKeyboardControlSession";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

function executionStatusKey(status: string) {
  if (status === "executed") return "panels.executed";
  return status === "blocked" ? "panels.blocked" : "panels.ignored";
}

export function RemoteKeyboardControllerOverlay() {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  const remoteKeyboardControlSession = useRemoteKeyboardControlSession();
  const {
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
  } = remoteKeyboardControlSession;

  const flushTextBuffer = useCallback(() => {
    if (textTimerRef.current !== null) window.clearTimeout(textTimerRef.current);
    textTimerRef.current = null;
    const text = textBufferRef.current;
    textBufferRef.current = "";
    if (text) enqueueCommand({ type: "insert-text", text });
  }, [enqueueCommand, textBufferRef, textTimerRef]);

  const queueText = useCallback(
    (text: string) => {
      textBufferRef.current += text;
      if (Array.from(textBufferRef.current).length >= MAX_TEXT_BATCH_CODE_POINTS) {
        flushTextBuffer();
        return;
      }
      if (textTimerRef.current === null) textTimerRef.current = window.setTimeout(flushTextBuffer, TEXT_BATCH_DELAY_MS);
    },
    [flushTextBuffer, textBufferRef, textTimerRef]
  );

  useEffect(() => {
    if (!keyboardActive) {
      textBufferRef.current = "";
      if (textTimerRef.current !== null) window.clearTimeout(textTimerRef.current);
      textTimerRef.current = null;
      return;
    }
    return () => {
      textBufferRef.current = "";
      if (textTimerRef.current !== null) window.clearTimeout(textTimerRef.current);
      textTimerRef.current = null;
    };
  }, [keyboardActive, textBufferRef, textTimerRef]);

  useEffect(() => {
    if (!sessionId || !keyboardActive) return;
    let cancelled = false;
    const bind = () => {
      if (cancelled) return;
      void requestRemoteControlRealtime({ type: "remote-control:bind-keyboard-controller", sessionId }).catch(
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
      if (message.type !== "remote-control:keyboard-result") return;
      const result = message.result as KeyboardResultView | undefined;
      if (!result || result.sessionId !== sessionId) return;
      setLastResult(result);
      if (result.status === "blocked" || result.status === "ignored") {
        const text = getKeyboardErrorForReason(result.reason, t);
        if (text) setError(text);
      } else if (result.status === "executed") setError(null);
    });
    bind();
    return () => {
      cancelled = true;
      unsubscribeReady();
      unsubscribeMessages();
      void requestRemoteControlRealtime({ type: "remote-control:unbind-keyboard-controller", sessionId }).catch(
        () => undefined
      );
    };
  }, [keyboardActive, sessionId, t, setError, setLastResult]);
  if (!target || !session || !portalHost) return null;

  const statusLabel = lastResult
    ? translateRemoteSupportPhase5Text(mt(executionStatusKey(lastResult.status)), language)
    : null;

  const keyboardCapture = keyboardActive ? (
    <RemoteKeyboardCaptureField
      t={t}
      captureRef={captureRef}
      isComposingRef={isComposingRef}
      queueText={queueText}
      keyboardActive={keyboardActive}
      setError={setError}
      flushTextBuffer={flushTextBuffer}
      enqueueCommand={enqueueCommand}
    />
  ) : null;

  if (portalHost.dataset.remoteControlPanelMode === "unified") {
    if (!keyboardActive && !error) return null;
    return createPortal(
      <section
        className="border-t border-ink-border pt-1"
        data-screenfeed-ignore="true"
        data-testid="remote-keyboard-controller-overlay"
        data-remote-control-panel-section="keyboard"
      >
        {keyboardCapture}
        {error ? (
          <ErrorText className="mt-2 text-xs text-destructive-on-ink" role="alert">
            {error}
          </ErrorText>
        ) : null}
      </section>,
      portalHost
    );
  }
  const renderRemoteKeyboardSessionHeader = () => (
    <section
      className="w-full rounded-xl border bg-background/95 p-3 shadow-xs"
      data-screenfeed-ignore="true"
      data-testid="remote-keyboard-controller-overlay"
      data-remote-control-panel-section="keyboard"
    >
      <RemoteKeyboardSessionHeader
        keyboardActive={keyboardActive}
        t={t}
        session={session}
        mouseActive={mouseActive}
        busy={busy}
        stopKeyboard={stopKeyboard}
        enableKeyboard={enableKeyboard}
      />

      {passwordOpen && !keyboardActive && (
        <RemoteKeyboardPasswordForm
          confirmPasswordAndEnable={confirmPasswordAndEnable}
          t={t}
          password={password}
          setPassword={setPassword}
          language={language}
          busy={busy}
        />
      )}

      {keyboardCapture}

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>
          {keyboardActive ? t("Keyboard active") : mouseActive ? t("Enable keyboard") : t("Mouse control required")}
        </span>
        {statusLabel && <span className="shrink-0">{statusLabel}</span>}
      </div>
      {error && (
        <ErrorText className="mt-2 text-xs text-destructive" role="alert">
          {error}
        </ErrorText>
      )}
    </section>
  );
  return createPortal(renderRemoteKeyboardSessionHeader(), portalHost);
}
