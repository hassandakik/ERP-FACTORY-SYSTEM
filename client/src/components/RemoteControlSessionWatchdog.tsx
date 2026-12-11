import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { useRemoteControllerSession } from "@/components/RemoteControllerSessionContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translateRemoteSupportPhase5Text } from "@/i18n/remoteSupportPhase5Translations";
import { reconcileControlSession, type WatchdogState } from "./remoteControlWatchdogReconcile";

const RECONCILE_INTERVAL_MS = 2500;

function WatchdogNotice({
  state,
  message,
  username,
  t,
}: {
  state: WatchdogState;
  message: string | null;
  username: string;
  t: (value: string) => string;
}) {
  const failed = state === "error";
  return (
    <div
      className="fixed start-3 top-14 z-2147483645 flex max-w-[min(92vw,420px)] items-start gap-2 rounded-lg border bg-background/95 px-3 py-2 shadow-xl backdrop-blur-sm"
      data-screenfeed-ignore="true"
      data-testid="remote-control-session-watchdog"
      role={failed ? "alert" : "status"}
    >
      {failed ? (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      ) : state === "starting" ? (
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />
      ) : (
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      )}
      <div className="min-w-0">
        <p className="text-xs font-semibold">
          {failed
            ? t("Remote control unavailable")
            : state === "starting"
              ? t("Preparing remote control")
              : t("Control reconnecting")}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {message || `${t("Preparing the selected ERP tab for")} ${username}.`}
        </p>
      </div>
    </div>
  );
}

export function RemoteControlSessionWatchdog() {
  const { language } = useApplicationLanguage();
  const { target, session, adoptSession, refreshSession } = useRemoteControllerSession();
  const [state, setState] = useState<WatchdogState>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const runningRef = useRef(false);
  const lastHeartbeatRef = useRef(0);
  const nextStartAttemptAtRef = useRef(0);
  const conflictCountRef = useRef(0);
  const t = useCallback((value: string) => translateRemoteSupportPhase5Text(value, language), [language]);

  useEffect(() => {
    lastHeartbeatRef.current = 0;
    nextStartAttemptAtRef.current = 0;
    conflictCountRef.current = 0;
    setState(target ? "waiting" : "idle");
    setMessage(null);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;

    const reconcile = async () => {
      if (cancelled || runningRef.current || document.visibilityState !== "visible") return;
      runningRef.current = true;
      try {
        await reconcileControlSession({
          target,
          session,
          isCancelled: () => cancelled,
          lastHeartbeatRef,
          nextStartAttemptAtRef,
          conflictCountRef,
          adoptSession,
          refreshSession,
          setState,
          setMessage,
          t,
        });
      } finally {
        runningRef.current = false;
      }
    };

    void reconcile();
    const intervalId = window.setInterval(() => void reconcile(), RECONCILE_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void reconcile();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      runningRef.current = false;
    };
  }, [adoptSession, refreshSession, session, t, target]);

  if (!target || state === "idle" || state === "ready") return null;

  return <WatchdogNotice state={state} message={message} username={target.username} t={t} />;
}
