import { CodeLabel } from "@/components/CodeLabel";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { RunRow } from "./BackupRunRow";
import type { BackupRun } from "./ExportCenterTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

interface BackupHistoryCardProps {
  recentRunCount: number;
  filteredRuns: BackupRun[];
  showHistory: boolean;
  setShowHistory: (v: boolean | ((v: boolean) => boolean)) => void;
  historyFilter: string;
  setHistoryFilter: (f: string) => void;
}

/** The collapsible list of recent backup runs with its status filter. */
export function BackupHistoryCard({
  recentRunCount,
  filteredRuns,
  showHistory,
  setShowHistory,
  historyFilter,
  setHistoryFilter,
}: BackupHistoryCardProps) {
  const { t, tNode } = useModuleTranslation(settingsExportsCatalog);
  return (
    <Card>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 p-4 text-start hover-elevate"
        onClick={() => setShowHistory((v) => !v)}
        data-testid="button-toggle-history"
      >
        <span className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-muted-foreground" />
          <span>
            <span className="block text-sm font-medium">{t("settings-exports.exportHistory")}</span>
            <span className="block text-xs text-muted-foreground">
              {tNode("settings-exports.ofRecentRuns", { count: filteredRuns.length, recentRunCount })}
            </span>
          </span>
        </span>
        {showHistory ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
        )}
      </button>

      {showHistory && (
        <div className="border-t p-4 space-y-3">
          {/* Filter pills */}
          {recentRunCount > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {["all", "success", "failed", "running"].map((f) => (
                <button
                  key={f}
                  onClick={() => setHistoryFilter(f)}
                  className={`px-2.5 py-1 rounded-sm text-xs font-medium transition-colors ${historyFilter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover-elevate"}`}
                  data-testid={`filter-history-${f}`}
                >
                  <CodeLabel code={f} />
                </button>
              ))}
            </div>
          )}

          {filteredRuns.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {recentRunCount === 0
                ? t("settings-exports.noBackupRunsRecorded")
                : t("settings-exports.noRunsMatchThis")}
            </p>
          ) : (
            <div className="space-y-2">
              {filteredRuns.map((run) => (
                <RunRow key={run.id} run={run} />
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
