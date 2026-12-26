import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { renderControlToggle, renderCommandForm, resolveControlStatus } from "./remoteMouseControls";

import { createPortal } from "react-dom";
import { Loader2, MousePointer2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translateRemoteSupportPhase4Text } from "@/i18n/remoteSupportPhase4Translations";
import { useRemoteMouseControlSession } from "./useRemoteMouseControlSession";
import { useRemoteMouseCommandQueue, useRemoteMouseResultSubscription } from "./useRemoteMouseCommandQueue";

function useRemoteMouseControllerOverlayState() {
  const {
    activeSessionIdRef,
    authorizeCombined,
    authorizeMouse,
    busy,
    combinedEnabled,
    commandTailRef,
    confirmPasswordAndAuthorize,
    confirmPasswordAndAuthorizeCombined,
    controlEnabled,
    error,
    keyboardActive,
    language,
    lastResult,
    password,
    passwordOpen,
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
    session,
    sessionId,
    sessionTargetUserId,
    setBusy,
    setError,
    setLastResult,
    setPassword,
    setPasswordOpen,
    setScreenImage,
    stopMouse,
    t,
    target,
  } = useRemoteMouseControlSession();
  const { stopCombined } = useRemoteMouseCommandQueue({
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
  });
  useRemoteMouseResultSubscription({ controlEnabled, sessionId, setError, setLastResult, t });
  return {
    authorizeCombined,
    authorizeMouse,
    busy,
    combinedEnabled,
    confirmPasswordAndAuthorize,
    confirmPasswordAndAuthorizeCombined,
    controlEnabled,
    error,
    language,
    lastResult,
    password,
    passwordOpen,
    portalHost,
    session,
    setPassword,
    stopCombined,
    stopMouse,
    t,
    target,
  };
}

export function RemoteMouseControllerOverlay() {
  const {
    authorizeCombined,
    authorizeMouse,
    busy,
    combinedEnabled,
    confirmPasswordAndAuthorize,
    confirmPasswordAndAuthorizeCombined,
    controlEnabled,
    error,
    language,
    lastResult,
    password,
    passwordOpen,
    portalHost,
    session,
    setPassword,
    stopCombined,
    stopMouse,
    t,
    target,
  } = useRemoteMouseControllerOverlayState();

  if (!target || !session || !portalHost) return null;

  const statusLabel = resolveControlStatus(lastResult, t);
  if (portalHost.dataset.remoteControlPanelMode === "unified") {
    const renderRemoteMouseControllerOverlay = () => (
      <section
        className="space-y-2 text-sm"
        data-screenfeed-ignore="true"
        data-testid="remote-mouse-controller-overlay"
        data-remote-control-panel-section="mouse"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 text-xs text-slate-300">
            {combinedEnabled ? t("Mouse and keyboard active") : t("Read-only until explicitly enabled")}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={combinedEnabled}
            aria-label={t("Mouse & keyboard control")}
            disabled={busy}
            data-testid="button-toggle-remote-control"
            onClick={() => void (combinedEnabled ? stopCombined() : authorizeCombined())}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-300 disabled:cursor-wait disabled:opacity-50 ${combinedEnabled ? "border-blue-400 bg-blue-600" : "border-slate-600 bg-slate-700"}`}
          >
            <span
              className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${combinedEnabled ? "translate-x-6" : "translate-x-1"}`}
            />
          </button>
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {t("ERP tab only")} · {t("Only safe search, filter and explicitly approved fields can be edited.")}
        </p>
        {passwordOpen &&
          !combinedEnabled &&
          renderCommandForm(confirmPasswordAndAuthorizeCombined, t, password, setPassword, busy)}
        {statusLabel ? <p className="text-[11px] text-muted-foreground">{statusLabel}</p> : null}
        {error ? (
          <p className="text-xs text-red-300" role="alert">
            {error}
            <ErrorHelpButton />
          </p>
        ) : null}
      </section>
    );
    return createPortal(renderRemoteMouseControllerOverlay(), portalHost);
  }
  const renderMousePointer2 = () => (
    <section
      className="w-full rounded-xl border bg-background/95 p-3 shadow-xs"
      data-screenfeed-ignore="true"
      data-testid="remote-mouse-controller-overlay"
      data-remote-control-panel-section="mouse"
    >
      <div className="flex items-start gap-2">
        <div className="rounded-md bg-primary/10 p-1.5 text-primary">
          {controlEnabled ? <MousePointer2 className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {t("Mouse control")} · {session.targetUsername}
          </p>
          <p className="text-xs text-muted-foreground">
            {translateRemoteSupportPhase4Text("ERP tab only", language)} · {t("Safe viewing and navigation")} ·{" "}
            {t("Keyboard disabled")}
          </p>
        </div>
        {renderControlToggle(controlEnabled, stopMouse, busy, t, authorizeMouse)}
      </div>

      {passwordOpen && !controlEnabled && (
        <form
          className="mt-3 space-y-2 border-t pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void confirmPasswordAndAuthorize();
          }}
        >
          <p className="text-xs font-medium">
            {t("Confirm your password to enable mouse control for up to 5 minutes.")}
          </p>
          <div className="flex gap-2">
            <Input
              autoFocus
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t("Password")}
              className="h-9"
              data-testid="input-remote-mouse-password"
            />
            <Button type="submit" size="sm" className="h-9" disabled={!password || busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t("Confirm")}
            </Button>
          </div>
        </form>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>
          {controlEnabled
            ? t("Active: click and scroll on allowlisted controls")
            : t("Read-only until explicitly enabled")}
        </span>
        {statusLabel && <span className="shrink-0">{statusLabel}</span>}
      </div>
      {error && (
        <p className="mt-2 text-xs text-destructive" role="alert">
          {error}
          <ErrorHelpButton />
        </p>
      )}
    </section>
  );
  return createPortal(renderMousePointer2(), portalHost);
}
