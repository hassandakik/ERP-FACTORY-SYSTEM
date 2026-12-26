// Extracted from ./RawStockOperationsPanel.tsx
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { codeBadge, statusBadge } from "./presentation";
import type { FullAuditResult } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { RecalcApplyResponse } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export function RawStockFullAuditTab({
  auditLoading,
  fullAudit,
  applyAllSafeMutation,
  handleApplyAllSafe,
  autoApplyFxMutation,
}: {
  auditLoading: boolean;
  fullAudit: FullAuditResult | undefined;
  applyAllSafeMutation: UseMutationResult<
    RecalcApplyResponse,
    unknown,
    { includeHistoricalContainers: boolean; includeCompletedBatches: boolean },
    unknown
  >;
  handleApplyAllSafe: () => void;
  autoApplyFxMutation: UseMutationResult<
    { results: { containerNumber: string; rate: number | null; applied: boolean; reason?: string }[]; applied: number },
    unknown,
    number[],
    unknown
  >;
}) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="space-y-4">
      {auditLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !fullAudit ? (
        <div className="text-sm text-muted-foreground py-12 text-center">{t("factory-raw.loadingAudit")}</div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {auditSummaryStats(fullAudit.summary).map(({ label, value, cls }) => (
              <div key={label} className="border rounded-md p-3 bg-card text-center space-y-1">
                <div className={`text-xl font-bold ${cls}`}>{value}</div>
                <div className="text-[11px] text-muted-foreground leading-tight">{label}</div>
              </div>
            ))}
          </div>

          {fullAudit.summary.safeRepairsAvailable > 0 && (
            <div className="flex items-center gap-3 border border-warning-soft-border bg-warning-soft rounded-md p-3">
              <ShieldAlert className="h-4 w-4 text-warning-soft-foreground shrink-0" />
              <p className="text-xs text-warning-soft-foreground flex-1">
                {tNode("factory-raw.containerSCanBe", { safeRepairsAvailable: fullAudit.summary.safeRepairsAvailable })}
              </p>
              <Button
                size="sm"
                className="shrink-0 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={applyAllSafeMutation.isPending}
                onClick={handleApplyAllSafe}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {applyAllSafeMutation.isPending ? t("factory-raw.applying") : t("factory-raw.applyAllSafe")}
              </Button>
            </div>
          )}

          {/* Audit rows table */}
          <div className="border rounded-md overflow-hidden bg-card shadow-xs">
            <DataTable
              columns={[
                {
                  id: "container",
                  header: t("factory-raw.container"),
                  className: "font-mono text-xs",
                  cell: (r) => r.containerNumber,
                },
                { id: "status", header: t("factory-raw.status"), cell: (r) => statusBadge(r.containerStatus) },
                { id: "issueCodes", header: t("factory-raw.issueCodes"), cell: (r) => r.codes.map(codeBadge) },
                {
                  id: "repairable",
                  header: t("factory-raw.repairable"),
                  align: "end",
                  cell: (r) => {
                    return r.safeToRepair ? (
                      <Badge variant="success">{t("factory-raw.yes")}</Badge>
                    ) : r.codes.includes("MANUAL_REVIEW_REQUIRED") ? (
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-xs px-2 text-blue-600 border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20"
                          disabled={autoApplyFxMutation.isPending}
                          onClick={() => autoApplyFxMutation.mutate([r.containerId])}
                        >
                          {t("factory-raw.applyRateFromFx")}
                        </Button>
                        <Badge variant="warning">{t("factory-raw.manualReview")}</Badge>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    );
                  },
                },
              ]}
              rows={fullAudit.rows.filter((r) => !r.codes.includes("CORRECT") && !r.codes.includes("FULLY_USED"))}
              rowKey={(r) => r.containerId}
            />
          </div>
        </>
      )}
    </div>
  );
}

function auditSummaryStats(summary: FullAuditResult["summary"]) {
  return [
    { label: factoryRawText("factory-raw.scanned"), value: summary.totalContainersScanned, cls: "text-foreground" },
    {
      label: factoryRawText("factory-raw.correct"),
      value: summary.containersCorrect,
      cls: "text-success-soft-foreground",
    },
    {
      label: factoryRawText("factory-raw.safeRepairs"),
      value: summary.safeRepairsAvailable,
      cls: "text-destructive-soft-foreground",
    },
    {
      label: factoryRawText("factory-raw.unresolvedFx"),
      value: summary.unresolvedFxContainers,
      cls: "text-warning-soft-foreground",
    },
    {
      label: factoryRawText("factory-raw.containerCostMismatch"),
      value: summary.containerCostMismatches,
      cls: "text-destructive-soft-foreground",
    },
    {
      label: factoryRawText("factory-raw.activeRsMismatch"),
      value: summary.activeRawStockMismatches,
      cls: "text-destructive-soft-foreground",
    },
    {
      label: factoryRawText("factory-raw.zeroCostSources"),
      value: summary.zeroCostSources,
      cls: "text-destructive-soft-foreground",
    },
    {
      label: factoryRawText("factory-raw.nonzeroSourceMismatch"),
      value: summary.nonZeroSourceCostMismatches,
      cls: "text-destructive-soft-foreground",
    },
  ];
}
