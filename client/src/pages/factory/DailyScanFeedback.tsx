// The result panel for the last Daily Scan entry. Extracted from ./DailyScan.tsx.
import { X, CheckCircle2, AlertCircle } from "lucide-react";
import type { useDailyScanState } from "./useDailyScanState";

type LastScan = NonNullable<ReturnType<typeof useDailyScanState>["lastScan"]>;

const TONES = {
  success: {
    panel: "bg-green-50 border-green-200 dark:bg-green-950/60 dark:border-green-800",
    icon: "text-green-600 dark:text-green-400",
    title: "text-green-900 dark:text-green-200",
    message: "text-green-700 dark:text-green-300",
  },
  warn: {
    panel: "bg-amber-50 border-amber-200 dark:bg-amber-950/60 dark:border-amber-800",
    icon: "text-amber-600 dark:text-amber-400",
    title: "text-amber-900 dark:text-amber-200",
    message: "text-amber-700 dark:text-amber-300",
  },
  error: {
    panel: "bg-red-50 border-red-200 dark:bg-red-950/60 dark:border-red-800",
    icon: "text-red-600 dark:text-red-400",
    title: "text-red-900 dark:text-red-200",
    message: "text-red-700 dark:text-red-300",
  },
};

export function DailyScanFeedback({ lastScan, onDismiss }: { lastScan: LastScan; onDismiss: () => void }) {
  const tone = lastScan.type === "success" ? TONES.success : lastScan.type === "warn" ? TONES.warn : TONES.error;
  const Icon = lastScan.type === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div
      className={`fixed bottom-6 left-6 right-6 z-50 flex items-start gap-3 rounded-md border px-4 py-3 shadow-lg sm:left-auto sm:w-72 ${tone.panel}`}
      data-testid="panel-scan-feedback"
    >
      <div className="mt-0.5 shrink-0">
        <Icon className={`h-5 w-5 ${tone.icon}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-semibold font-mono truncate ${tone.title}`}>{lastScan.refCode}</p>
        {(lastScan.articleCode || lastScan.productName) && (
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {[lastScan.articleCode, lastScan.productName].filter(Boolean).join(" · ")}
          </p>
        )}
        <p className={`text-xs mt-0.5 ${tone.message}`}>{lastScan.message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss scan message"
        className="shrink-0 text-muted-foreground hover:text-foreground"
        data-testid="button-scan-feedback-dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
