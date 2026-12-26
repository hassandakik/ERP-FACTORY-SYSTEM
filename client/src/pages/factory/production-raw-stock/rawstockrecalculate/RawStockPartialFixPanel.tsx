import type { RecalcRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { CheckCircle2, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { formatNumber } from "@/lib/formatNumber";

import { useRawStockRecalculate } from "../useRawStockRecalculate";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, FactoryRawMessage } from "@/i18n/catalog/factory-raw";

interface RawStockPartialFixPanelProps {
  rawStock: ReturnType<typeof useRawStockRecalculate>;
}

const RAW_STOCK_PARTIAL_FIX_PANEL_COLUMNS: DataTableColumn<RecalcRow>[] = [
  {
    id: "container",
    header: <FactoryRawMessage k="factory-raw.container" />,
    className: "font-mono text-xs",
    cell: (r) => r.containerNumber,
  },
  {
    id: "supplier",
    header: <FactoryRawMessage k="factory-raw.supplier" />,
    className: "text-xs text-muted-foreground",
    cell: (r) => r.supplierName || "—",
  },
  {
    id: "status",
    header: <FactoryRawMessage k="factory-raw.status" />,
    cell: (r) => (
      <Badge variant="outline" className="text-[11px] text-muted-foreground">
        {r.containerStatus}
      </Badge>
    ),
  },
  {
    id: "receivedKg",
    header: <FactoryRawMessage k="factory-raw.receivedKg" />,
    numeric: true,
    className: "font-mono text-xs",
    cell: (r) => formatNumber(r.receivedKg),
  },
  {
    id: "oldKg",
    header: <FactoryRawMessage k="factory-raw.oldKg" />,
    numeric: true,
    className: "font-mono text-xs text-muted-foreground",
    cell: (r) => <>${r.old.costPerKgUsd.toFixed(6)}</>,
  },
  {
    id: "correctKg",
    header: <FactoryRawMessage k="factory-raw.correctKg" />,
    numeric: true,
    className: "font-mono text-xs font-medium text-success-soft-foreground",
    cell: (r) => <>${r.next.costPerKgUsd.toFixed(6)}</>,
  },
  {
    id: "diffPercent",
    header: <FactoryRawMessage k="factory-raw.diff" />,
    align: "end",
    cell: (r) => <CostDiffBadge pct={r.diffPct} />,
  },
];

export function RawStockPartialFixPanel({ rawStock }: RawStockPartialFixPanelProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    wrapAdminAction,
    activeTab,
    partialOffloadScan,
    partialOffloadLoading,
    refetchPartialOffload,
    partialOffloadApplyMutation,
  } = rawStock;

  return (
    <>
      {/* ── Tab: Partial Offload Fix ──────────────────────────────────────── */}
      {activeTab === "partialfix" && (
        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold leading-tight">{t("factory-raw.partialOffloadLegacyCost")}</h2>
            <p className="text-xs text-muted-foreground leading-tight max-w-2xl">
              {tNode("factory-raw.findsContainersThatWere", {
                span: <span className="font-mono">{t("factory-raw.totalLandedCostActual")}</span>,
              })}
            </p>
          </div>

          {partialOffloadLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : !partialOffloadScan ? (
            <div className="text-xs text-muted-foreground py-6 text-center border rounded-md bg-card">
              {t("factory-raw.loadingScan")}
            </div>
          ) : partialOffloadScan.affected.length === 0 ? (
            <div className="space-y-2">
              <div className="text-xs text-success-soft-foreground py-6 text-center border border-success-soft-border rounded-md bg-success-soft">
                {tNode("factory-raw.noPartialOffloadCost", { totalScanned: partialOffloadScan.totalScanned })}
              </div>
              {partialOffloadScan.skippedFx.length > 0 && (
                <div className="text-xs text-warning-soft-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
                  {tNode("factory-raw.containerSSkippedUnresolved", { count: partialOffloadScan.skippedFx.length })}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="text-xs text-warning-soft-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
                {tNode("factory-raw.foundContainerSWith", {
                  count: <strong>{partialOffloadScan.affected.length}</strong>,
                  totalScanned: partialOffloadScan.totalScanned,
                  value:
                    partialOffloadScan.skippedFx.length > 0 &&
                    ` ${t("factory-raw.additionalSkippedUnresolvedFx", { count: String(partialOffloadScan.skippedFx.length) })}`,
                })}
              </div>

              <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                <DataTable
                  columns={RAW_STOCK_PARTIAL_FIX_PANEL_COLUMNS}
                  rows={partialOffloadScan.affected}
                  rowKey={(r) => r.containerId}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={voidAsync(() => refetchPartialOffload())}
                  disabled={partialOffloadLoading}
                  className="gap-2"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> {t("factory-raw.reScan")}
                </Button>
                <Button
                  size="sm"
                  disabled={partialOffloadApplyMutation.isPending}
                  onClick={() =>
                    wrapAdminAction(
                      () => partialOffloadApplyMutation.mutate(),
                      t("factory-raw.applyCorrectedLandedCost", { count: String(partialOffloadScan.affected.length) })
                    )
                  }
                  className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {partialOffloadApplyMutation.isPending
                    ? t("factory-raw.applying2")
                    : t("factory-raw.fixAll", { count: String(partialOffloadScan.affected.length) })}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

function CostDiffBadge({ pct }: { pct: number }) {
  return (
    <Badge
      variant="destructive"
      className="bg-destructive-soft text-destructive-soft-foreground border-transparent text-[11px]"
    >
      {pct > 0 ? "+" : ""}
      {pct.toFixed(1)}%
    </Badge>
  );
}
