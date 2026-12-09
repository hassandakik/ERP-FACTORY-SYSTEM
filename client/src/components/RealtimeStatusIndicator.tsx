import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";

type RealtimeStatus = "connecting" | "ready" | "disconnected";

function currentStatus(): RealtimeStatus | undefined {
  if (typeof document === "undefined") return undefined;
  return document.documentElement.dataset.realtimeStatus as RealtimeStatus | undefined;
}

/**
 * Tells the user when the live-update link (the WebSocket that refreshes open
 * screens after other people's changes) is down. It shows once the link has
 * been lost for `graceMs` and stays, through the reconnect attempts, until the
 * server confirms the link again. A first connection that is still opening
 * shows nothing.
 */
export function RealtimeStatusIndicator({ graceMs = 2_000 }: { graceMs?: number }) {
  const language = useOptionalApplicationLanguage();
  const t = language?.t ?? ((key: keyof typeof applicationEnglishTranslations) => applicationEnglishTranslations[key]);
  const [lost, setLost] = useState(() => currentStatus() === "disconnected");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onStatus = (event: Event) => {
      const status = (event as CustomEvent<{ status?: RealtimeStatus }>).detail?.status;
      if (status === "disconnected") setLost(true);
      if (status === "ready") setLost(false);
    };
    window.addEventListener("erp:realtime-status", onStatus);
    return () => window.removeEventListener("erp:realtime-status", onStatus);
  }, []);

  useEffect(() => {
    if (!lost) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), graceMs);
    return () => clearTimeout(timer);
  }, [lost, graceMs]);

  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full px-3 py-1.5 flex items-center gap-2 text-xs border-b bg-amber-500/10 text-amber-800 dark:text-amber-300"
      data-testid="realtime-status-indicator"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t("realtime.disconnected")}</span>
    </div>
  );
}
