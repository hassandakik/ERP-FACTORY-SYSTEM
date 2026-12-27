// Extracted from ./MergeHistoryCard.tsx

import { formatDate } from "@/lib/format";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { RotateCcw } from "lucide-react";
import type { MergeLogEntry } from "../types";
import type { RefetchOptions } from "@tanstack/query-core";
import type { QueryObserverResult } from "@tanstack/query-core";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  settingsDataToolsCatalog,
  SettingsDataToolsMessage,
  settingsDataToolsText,
} from "@/i18n/catalog/settings-data-tools";

const KEPT_ITEM_TO_DATE_COLUMNS: DataTableColumn<MergeLogEntry>[] = [
  {
    id: "keptItem",
    get header() {
      return settingsDataToolsText("settings-data-tools.keptItem");
    },
    cell: (log) => (
      <>
        <p className="font-medium text-sm">{log.keptItemName}</p>
        <p className="text-xs text-muted-foreground">{log.keptItemCode}</p>
      </>
    ),
  },
  {
    id: "mergedAway",
    get header() {
      return settingsDataToolsText("settings-data-tools.mergedAway");
    },
    cell: (log) => (
      <>
        <p className="font-medium text-sm">{log.mergedItemName}</p>
        <p className="text-xs text-muted-foreground">{log.mergedItemCode}</p>
      </>
    ),
  },
  {
    id: "date",
    get header() {
      return settingsDataToolsText("settings-data-tools.date");
    },
    className: "text-sm text-muted-foreground whitespace-nowrap",
    cell: (log) => (
      <>
        {formatDate(log.mergedAt)}
        {log.source === "historical" && (
          <Badge variant="outline" className="ms-2 text-[11px]">
            <SettingsDataToolsMessage k="settings-data-tools.historical" />
          </Badge>
        )}
      </>
    ),
  },
];

export function MergeHistoryTable({
  isLoading,
  historicalLoading,
  isError,
  allLogs,
  refetch,
  historicalLogs,
  logs,
  setHistoricalRestoreTarget,
  setUnmergeTarget,
}: {
  isLoading: boolean;
  historicalLoading: boolean;
  isError: boolean;
  allLogs: MergeLogEntry[];
  refetch: (options?: RefetchOptions) => Promise<QueryObserverResult<MergeLogEntry[], Error>>;
  historicalLogs: MergeLogEntry[];
  logs: MergeLogEntry[];
  setHistoricalRestoreTarget: Dispatch<SetStateAction<MergeLogEntry | null>>;
  setUnmergeTarget: Dispatch<SetStateAction<MergeLogEntry | null>>;
}) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <>
      {isLoading || historicalLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : isError && allLogs.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("settings-data-tools.tryAgain")} />
      ) : allLogs.length === 0 ? (
        <EmptyState title={t("settings-data-tools.noMergesRecordedFor")} />
      ) : (
        <>
          {historicalLogs.length > 0 && logs.length === 0 && (
            <p className="text-xs text-muted-foreground mb-3">{t("settings-data-tools.theseMergesWereDone")}</p>
          )}
          {historicalLogs.length > 0 && logs.length > 0 && (
            <p className="text-xs text-muted-foreground mb-3">
              {tNode("settings-data-tools.entriesMarkedWereDone", {
                span: <span className="font-medium">{t("settings-data-tools.historical")}</span>,
              })}
            </p>
          )}
          <DataTable
            columns={[
              ...KEPT_ITEM_TO_DATE_COLUMNS,
              {
                id: "actions",
                header: "",
                label: t("settings-data-tools.actions"),
                headerClassName: "w-32",
                phone: "actions",
                cell: (log) =>
                  log.source === "historical" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setHistoricalRestoreTarget(log)}
                      data-testid={`button-hist-restore-${log.mergedItemId}`}
                    >
                      <RotateCcw className="h-3 w-3 me-1" />
                      {t("settings-data-tools.restore")}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setUnmergeTarget(log)}
                      data-testid={`button-unmerge-${log.id}`}
                    >
                      <RotateCcw className="h-3 w-3 me-1" />
                      {t("settings-data-tools.unmerge")}
                    </Button>
                  ),
              },
            ]}
            rows={allLogs}
            rowKey={(log, idx) => log.id ?? `hist-${idx}`}
            rowProps={(log, idx) => ({ "data-testid": `row-merge-log-${log.id ?? idx}` })}
          />
        </>
      )}
    </>
  );
}
