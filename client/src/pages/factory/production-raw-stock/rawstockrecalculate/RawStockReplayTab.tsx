import { formatUsd } from "@/lib/moneyDisplay";
// Extracted from ./RawStockReplayPanel.tsx
import type { ReplaySupplierRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

import { getRawStockErrorMessage } from "../useRawStockRecalculate";
import type { RawStockReplayPanelModel } from "./RawStockReplayPanelModel";
import { RawStockReplaySelectionControls } from "./RawStockReplaySelectionControls";
import { RawStockReplayPrepareControls } from "./RawStockReplayPrepareControls";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, FactoryRawMessage, factoryRawText } from "@/i18n/catalog/factory-raw";

type RawStockReplayRow = {
  s: ReplaySupplierRow;
  delta: number;
  isChecked: boolean;
  hasQuantityGap: boolean;
  kgGap: number;
};

const SUPPLIER_TO_STATUS_COLUMNS: DataTableColumn<RawStockReplayRow>[] = [
  {
    id: "supplier",
    header: <FactoryRawMessage k="factory-raw.supplier" />,
    className: "font-medium",
    phone: "title",
    cell: ({ s }) => s.supplierName,
  },
  {
    id: "currentRate",
    header: <FactoryRawMessage k="factory-raw.currentRate" />,
    numeric: true,
    className: "font-mono",
    cell: ({ s }) => <>{formatUsd(s.currentStoredRate, 6)}</>,
  },
  {
    id: "replayEndRate",
    header: <FactoryRawMessage k="factory-raw.replayEndRate" />,
    numeric: true,
    className: "font-mono",
    cell: ({ s }) => <>{formatUsd(s.endingExpectedRate, 6)}</>,
  },
  {
    id: "column5",
    header: "Δ",
    numeric: true,
    className: ({ delta }) =>
      `font-mono ${Math.abs(delta) > 0.000001 ? (delta > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground") : "text-muted-foreground"}`,
    cell: ({ delta }) => (
      <>
        {delta > 0 ? "+" : ""}
        {delta.toFixed(6)}
      </>
    ),
  },
  {
    id: "sources",
    header: <FactoryRawMessage k="factory-raw.sources2" />,
    align: "end",
    cell: ({ s }) => s.affectedSourceCount,
  },
  {
    id: "batches",
    header: <FactoryRawMessage k="factory-raw.batches" />,
    align: "end",
    cell: ({ s }) => s.affectedBatchCount,
  },
  {
    id: "bales",
    header: <FactoryRawMessage k="factory-raw.bales" />,
    align: "end",
    cell: ({ s }) => s.affectedBaleCount,
  },
  {
    id: "status",
    header: <FactoryRawMessage k="factory-raw.status" />,
    cell: ({ s, hasQuantityGap, kgGap }) => {
      return s.safeToRepair ? (
        <Badge variant="success" className="text-[11px]">
          <FactoryRawMessage k="factory-raw.safe" />
        </Badge>
      ) : hasQuantityGap ? (
        <div className="flex flex-col gap-0.5">
          <Badge variant="warning" className="text-[11px]">
            {s.reasons[0]}
          </Badge>
          <span className="text-[11px] text-muted-foreground">
            <FactoryRawMessage k="factory-raw.gapKg" params={{ kgGap: kgGap.toFixed(3) }} />
          </span>
        </div>
      ) : (
        <Badge
          variant="destructive"
          className="bg-destructive-soft text-destructive-soft-foreground border-transparent text-[11px]"
        >
          {s.reasons[0] || <FactoryRawMessage k="factory-raw.manualReview" />}
        </Badge>
      );
    },
  },
];

export function RawStockReplayTab({ m }: { m: RawStockReplayPanelModel }) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const { replayPreview } = m;
  const { selectedSupplierIds } = m;
  const resolveReplayPreviewSummarySafe = (activeReplayPreview: NonNullable<typeof replayPreview>) =>
    activeReplayPreview.summary.safeSuppliers === 0 &&
    activeReplayPreview.supplierRows.length > 0 && (
      <div className="text-sm text-muted-foreground py-8 text-center border rounded-md bg-card">
        {tNode("factory-raw.noSuppliersAreSafe", {
          value:
            activeReplayPreview.summary.manualReviewSuppliers > 0 &&
            ` ${t("factory-raw.supplierSRequireManual", { manualReviewSuppliers: String(activeReplayPreview.summary.manualReviewSuppliers) })}`,
        })}
      </div>
    );
  return (
    <>
      {m.activeTab === "replay" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs text-muted-foreground max-w-2xl">
              {t("factory-raw.replaysContainerReceiptsAdjust")}
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={m.replayLoading}
              onClick={voidAsync(() => m.refetchReplay())}
              className="gap-2"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("factory-raw.refresh")}
            </Button>
          </div>

          {m.isReplayError && (
            <div className="border border-destructive-soft-border bg-destructive-soft rounded-md p-3 text-sm text-destructive-soft-foreground space-y-2">
              <div className="font-medium">{t("factory-raw.failedToLoadHistorical")}</div>
              <div className="text-xs">
                {getRawStockErrorMessage(
                  m.replayErrorMsg,
                  factoryRawText("factory-raw.anUnexpectedErrorOccurredCheck")
                )}
              </div>
              <Button size="sm" variant="outline" onClick={voidAsync(() => m.refetchReplay())}>
                {t("factory-raw.retry")}
              </Button>
            </div>
          )}

          {m.replayLoading && (
            <div className="text-sm text-muted-foreground py-12 text-center">
              {t("factory-raw.computingHistoricalCostReplay")}
            </div>
          )}

          {replayPreview && !m.replayLoading && (
            <div className="space-y-4">
              {/* Summary cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: t("factory-raw.containersScanned"), value: replayPreview.summary.containersScanned },
                  { label: t("factory-raw.suppliersScanned"), value: replayPreview.summary.suppliersScanned },
                  {
                    label: t("factory-raw.safeToRepair"),
                    value: replayPreview.summary.safeSuppliers,
                    cls: "text-success-soft-foreground",
                  },
                  {
                    label: t("factory-raw.manualReview"),
                    value: replayPreview.summary.manualReviewSuppliers,
                    cls: "text-warning-soft-foreground",
                  },
                  {
                    label: t("factory-raw.sourceMismatches"),
                    value: replayPreview.summary.sourceMismatches,
                    cls: replayPreview.summary.sourceMismatches > 0 ? "text-destructive-soft-foreground" : undefined,
                  },
                  { label: t("factory-raw.batchesToUpdate"), value: replayPreview.summary.batchesToUpdate },
                  { label: t("factory-raw.balesToUpdate"), value: replayPreview.summary.balesToUpdate },
                  {
                    label: t("factory-raw.unresolvedFx"),
                    value: replayPreview.summary.unresolvedFx,
                    cls: replayPreview.summary.unresolvedFx > 0 ? "text-warning-soft-foreground" : undefined,
                  },
                ].map(({ label, value, cls }) => (
                  <div key={label} className="border rounded-md px-3 py-2 bg-card">
                    <div className={`text-lg font-bold tabular-nums ${cls || ""}`}>{value}</div>
                    <div className="text-xs text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>

              {replayPreview.summary.scanCoverageError && (
                <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground">
                  <strong>{t("factory-raw.scanCoverageMismatch")}</strong>{" "}
                  {tNode("factory-raw.someContainersCouldNot", {
                    containersScanned: replayPreview.summary.containersScanned,
                    totalReceivedContainers: replayPreview.summary.totalReceivedContainers,
                  })}
                </div>
              )}

              {replayPreview.summary.missingDates > 0 && (
                <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground">
                  {tNode("factory-raw.haveNoEffectiveDate", {
                    strong: (
                      <strong>
                        {tNode("factory-raw.eventS", { missingDates: replayPreview.summary.missingDates })}
                      </strong>
                    ),
                  })}
                </div>
              )}

              {replayPreview.summary.quantityTimelineMismatches > 0 && (
                <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground">
                  {tNode("factory-raw.haveAQuantityReconciliation", {
                    strong: (
                      <strong>
                        {tNode("factory-raw.supplierS", {
                          quantityTimelineMismatches: replayPreview.summary.quantityTimelineMismatches,
                        })}
                      </strong>
                    ),
                  })}
                </div>
              )}

              {/* Supplier rows */}
              {replayPreview.supplierRows.length > 0 && (
                <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                  <div className="bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground flex items-center gap-2">
                    {t("factory-raw.supplierTimelines")}
                    <Badge variant="outline" className="text-[11px]">
                      {tNode("factory-raw.supplierS2", { count: replayPreview.supplierRows.length })}
                    </Badge>
                  </div>
                  {/* FIX 11: Select All / Clear controls */}
                  {(() => {
                    const safeIds = replayPreview.supplierRows.filter((s) => s.safeToRepair).map((s) => s.supplierId);
                    return safeIds.length > 0 ? <RawStockReplaySelectionControls m={m} safeIds={safeIds} /> : null;
                  })()}
                  <DataTable
                    columns={[
                      {
                        id: "select",
                        header: "",
                        label: t("factory-raw.select"),
                        headerClassName: "w-8 ps-3",
                        className: "ps-3",
                        phone: "field",
                        cell: ({ s, isChecked }) => (
                          <Checkbox
                            checked={isChecked}
                            disabled={!s.safeToRepair}
                            aria-label={t("factory-raw.select2", { supplierName: String(s.supplierName) })}
                            onCheckedChange={(v) => {
                              const next = new Set(selectedSupplierIds);
                              if (v) next.add(s.supplierId);
                              else next.delete(s.supplierId);
                              m.setSelectedSupplierIds(next);
                              // DEFECT 3 FIX: Changing supplier selection invalidates the
                              // prepared token — user must re-Prepare after changing scope.
                              m.setPreparedReplayToken(null);
                            }}
                          />
                        ),
                      },
                      ...SUPPLIER_TO_STATUS_COLUMNS,
                    ]}
                    rows={replayPreview.supplierRows.map((s) => {
                      const delta = s.endingExpectedRate - s.currentStoredRate;
                      const isChecked = selectedSupplierIds.has(s.supplierId);
                      const hasQuantityGap = s.reasons.includes("TIMELINE_QUANTITY_MISMATCH");
                      const kgGap = Math.abs((s.replayRemainingKg ?? 0) - (s.authoritativeRemainingKg ?? 0));
                      return { s, delta, isChecked, hasQuantityGap, kgGap };
                    })}
                    rowKey={({ s }) => s.supplierId}
                    rowProps={() => ({ className: "text-xs" })}
                  />
                </div>
              )}
              {replayPreview.summary.safeSuppliers > 0 && (
                <RawStockReplayPrepareControls m={m} selectedSupplierIds={selectedSupplierIds} />
              )}
              {resolveReplayPreviewSummarySafe(replayPreview)}

              {replayPreview.supplierRows.length === 0 && (
                <div className="text-sm text-muted-foreground py-12 text-center border rounded-md bg-card">
                  {t("factory-raw.nothingToFixAll")}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
