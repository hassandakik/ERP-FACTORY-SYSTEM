// The result panel for the last Daily Scan entry. Extracted from ./DailyScan.tsx.
import { X, CheckCircle2, AlertCircle } from "lucide-react";
import type { useDailyScanState } from "./useDailyScanState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type LastScan = NonNullable<ReturnType<typeof useDailyScanState>["lastScan"]>;

const TONES = {
  success: {
    panel: "bg-success-soft border-success-soft-border",
    icon: "text-success-soft-foreground",
    title: "text-success-soft-foreground",
    message: "text-success-soft-foreground",
  },
  warn: {
    panel: "bg-warning-soft border-warning-soft-border",
    icon: "text-warning-soft-foreground",
    title: "text-warning-soft-foreground",
    message: "text-warning-soft-foreground",
  },
  error: {
    panel: "bg-destructive-soft border-destructive-soft-border",
    icon: "text-destructive-soft-foreground",
    title: "text-destructive-soft-foreground",
    message: "text-destructive-soft-foreground",
  },
};

export function DailyScanFeedback({ lastScan, onDismiss }: { lastScan: LastScan; onDismiss: () => void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const tone = lastScan.type === "success" ? TONES.success : lastScan.type === "warn" ? TONES.warn : TONES.error;
  const Icon = lastScan.type === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div
      className={`fixed bottom-6 start-6 end-6 z-50 flex items-start gap-3 rounded-md border px-4 py-3 shadow-lg sm:start-auto sm:w-72 ${tone.panel}`}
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
        aria-label={t("factory-production.dismissScanMessage")}
        className="shrink-0 text-muted-foreground hover:text-foreground"
        data-testid="button-scan-feedback-dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
