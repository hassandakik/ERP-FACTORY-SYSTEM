import type { SupplierRateAuditRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { UndoLogRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { RefreshCw, RotateCcw, Undo2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { useRawStockRecalculate } from "../useRawStockRecalculate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText, FactoryRawMessage } from "@/i18n/catalog/factory-raw";

interface RawStockHistoryPanelProps {
  rawStock: ReturnType<typeof useRawStockRecalculate>;
}

const APPLIED_AT_TO_STATUS_COLUMNS: DataTableColumn<UndoLogRow>[] = [
  {
    id: "appliedAt",
    header: <FactoryRawMessage k="factory-raw.appliedAt" />,
    className: "text-xs text-muted-foreground whitespace-nowrap",
    cell: (row) => new Date(row.appliedAt).toLocaleString(),
  },
  {
    id: "by",
    header: <FactoryRawMessage k="factory-raw.by" />,
    className: "text-xs text-muted-foreground",
    cell: (row) => row.username ?? factoryRawText("factory-raw.user", { userId: String(row.userId ?? "?") }),
  },
  {
    id: "containers",
    header: <FactoryRawMessage k="factory-raw.containers" />,
    className: "text-xs",
    cell: (row) => (
      <>
        <div className="font-medium text-foreground">{row.description}</div>
        {row.containerNumbers && row.containerNumbers.length > 0 && (
          <div className="font-mono text-[11px] text-muted-foreground mt-0.5">
            {row.containerNumbers.slice(0, 6).join(", ")}
            {row.containerNumbers.length > 6 &&
              ` ${factoryRawText("factory-raw.more", { value: String(row.containerNumbers.length - 6) })}`}
          </div>
        )}
      </>
    ),
  },
  {
    id: "status",
    header: <FactoryRawMessage k="factory-raw.status" />,
    cell: (row) => {
      return row.undoneAt ? (
        <Badge variant="outline" className="text-muted-foreground text-[11px]">
          <FactoryRawMessage
            k="factory-raw.undone"
            params={{
              toLocaleDateString: new Date(row.undoneAt).toLocaleDateString(),
              value: row.undoneByUsername
                ? ` ${factoryRawText("factory-raw.by2", { undoneByUsername: String(row.undoneByUsername) })}`
                : "",
            }}
          />
        </Badge>
      ) : (
        <Badge variant="success" className="text-[11px]">
          <FactoryRawMessage k="factory-raw.applied" />
        </Badge>
      );
    },
  },
];

const SUPPLIER_TO_STATUS_COLUMNS: DataTableColumn<SupplierRateAuditRow>[] = [
  {
    id: "supplier",
    header: <FactoryRawMessage k="factory-raw.supplier" />,
    className: "text-sm font-medium",
    phone: "title",
    cell: (row) => row.supplierName,
  },
  {
    id: "recomputeRateRestoreTo",
    header: <FactoryRawMessage k="factory-raw.preRecomputeRateRestore" />,
    numeric: true,
    className: "font-mono text-sm text-success-soft-foreground",
    cell: (row) => <>${row.oldRate.toFixed(6)}</>,
  },
  {
    id: "recomputedWrong",
    header: <FactoryRawMessage k="factory-raw.recomputedWrong" />,
    numeric: true,
    className: "font-mono text-sm text-destructive-soft-foreground",
    cell: (row) => <>${row.recomputedRate.toFixed(6)}</>,
  },
  {
    id: "currentRate",
    header: <FactoryRawMessage k="factory-raw.currentRate" />,
    numeric: true,
    className: "font-mono text-xs text-muted-foreground",
    cell: (row) => <>${row.currentRate.toFixed(6)}</>,
  },
  {
    id: "overwrittenAt",
    header: <FactoryRawMessage k="factory-raw.overwrittenAt" />,
    className: "text-xs text-muted-foreground whitespace-nowrap",
    cell: (row) => (
      <>
        {new Date(row.overwroteAt).toLocaleString()}
        {row.changedBy && (
          <span className="ms-1">
            <FactoryRawMessage k="factory-raw.by3" params={{ changedBy: row.changedBy }} />
          </span>
        )}
      </>
    ),
  },
  {
    id: "status",
    header: <FactoryRawMessage k="factory-raw.status" />,
    cell: (row) => {
      return row.canRestore ? (
        <Badge variant="warning" className="text-[11px]">
          <FactoryRawMessage k="factory-raw.restorable" />
        </Badge>
      ) : (
        <Badge
          variant="outline"
          className="text-muted-foreground text-[11px]"
          title={factoryRawText("factory-raw.currentRateNoLonger")}
        >
          <FactoryRawMessage k="factory-raw.alreadyChanged" />
        </Badge>
      );
    },
  },
];

export function RawStockHistoryPanel({ rawStock }: RawStockHistoryPanelProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    activeTab,
    setActiveTab,
    selectedRestoreIds,
    setSelectedRestoreIds,
    undoLog,
    undoLogLoading,
    refetchUndoLog,
    rateAuditRows,
    rateAuditLoading,
    refetchRateAudit,
    restorableRows,
    undoMutation,
    handleUndo,
    restoreRatesMutation,
    handleRestoreAll,
    handleRestoreSelected,
  } = rawStock;

  return (
    <>
      {/* ── Tab: History & Undo ────────────────────────────────────────────── */}
      {activeTab === "history" && (
        <div className="space-y-6">
          {/* ── Supplier Rate Recovery ──────────────────────────────────────── */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <HistoryPanelIntro />
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void refetchRateAudit();
                  void refetchUndoLog();
                }}
                className="gap-2 shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" /> {t("factory-raw.refresh")}
              </Button>
            </div>

            {rateAuditLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : !rateAuditRows || rateAuditRows.length === 0 ? (
              <div className="text-sm text-muted-foreground py-8 text-center border rounded-md bg-card">
                {t("factory-raw.noRecomputeSupplierRates")}
              </div>
            ) : (
              <>
                {restorableRows.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="text-xs text-warning-soft-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2 flex-1">
                      {tNode("factory-raw.wereOverwrittenAndCan", {
                        strong: <strong>{tNode("factory-raw.supplierRateS", { count: restorableRows.length })}</strong>,
                      })}{" "}
                      <button className="underline font-medium" onClick={() => setActiveTab("sources")}>
                        {t("factory-raw.sourceCostMismatches")}
                      </button>{" "}
                      {t("factory-raw.andClickFixAll")}
                    </div>
                    <div className="flex gap-2 shrink-0">
                      {selectedRestoreIds.size > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 border-warning-soft-border text-warning-soft-foreground hover:bg-warning-soft"
                          disabled={restoreRatesMutation.isPending}
                          onClick={handleRestoreSelected}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {tNode("factory-raw.restoreSelected", { size: selectedRestoreIds.size })}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
                        disabled={restoreRatesMutation.isPending}
                        onClick={handleRestoreAll}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoreRatesMutation.isPending
                          ? t("factory-raw.restoring")
                          : t("factory-raw.restoreAll", { count: String(restorableRows.length) })}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                  <DataTable
                    columns={[
                      {
                        id: "select",
                        header: (
                          <input
                            type="checkbox"
                            aria-label={t("factory-raw.selectAll")}
                            className="h-3.5 w-3.5"
                            checked={
                              restorableRows.length > 0 &&
                              restorableRows.every((r) => selectedRestoreIds.has(r.supplierId))
                            }
                            onChange={(e) => {
                              if (e.target.checked)
                                setSelectedRestoreIds(new Set(restorableRows.map((r) => r.supplierId)));
                              else setSelectedRestoreIds(new Set());
                            }}
                          />
                        ),
                        label: t("factory-raw.select"),
                        headerClassName: "w-8",
                        phone: "field",
                        cell: (row) => {
                          return (
                            row.canRestore && (
                              <input
                                type="checkbox"
                                aria-label={t("factory-raw.select2", { supplierName: String(row.supplierName) })}
                                className="h-3.5 w-3.5"
                                checked={selectedRestoreIds.has(row.supplierId)}
                                onChange={(e) => {
                                  const next = new Set(selectedRestoreIds);
                                  if (e.target.checked) next.add(row.supplierId);
                                  else next.delete(row.supplierId);
                                  setSelectedRestoreIds(next);
                                }}
                              />
                            )
                          );
                        },
                      },
                      ...SUPPLIER_TO_STATUS_COLUMNS,
                    ]}
                    rows={rateAuditRows}
                    rowKey={(row) => row.supplierId}
                    rowProps={(row) => ({ className: !row.canRestore ? "opacity-50" : "" })}
                  />
                </div>
              </>
            )}
          </div>

          <div className="border-t" />

          {/* ── Recalculation undo log ──────────────────────────────────────── */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold leading-tight">{t("factory-raw.recalculationHistory")}</h2>
                <p className="text-xs text-muted-foreground leading-tight">{t("factory-raw.eachRowIsA")}</p>
              </div>
            </div>

            {undoLogLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !undoLog || undoLog.length === 0 ? (
              <div className="text-sm text-muted-foreground py-12 text-center border rounded-md bg-card">
                {t("factory-raw.noRecalculationHistoryYet")}
              </div>
            ) : (
              <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                <DataTable
                  columns={[
                    ...APPLIED_AT_TO_STATUS_COLUMNS,
                    {
                      id: "action",
                      header: t("factory-raw.action"),
                      align: "end",
                      phone: "actions",
                      cell: (row) =>
                        !row.undoneAt && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 h-7 text-xs border-warning-soft-border text-warning-soft-foreground hover:bg-warning-soft"
                            disabled={undoMutation.isPending}
                            onClick={() => handleUndo(row)}
                          >
                            <Undo2 className="h-3 w-3" />
                            {t("factory-raw.undo")}
                          </Button>
                        ),
                    },
                  ]}
                  rows={undoLog}
                  rowKey={(row) => row.id}
                  rowProps={(row) => ({ className: row.undoneAt ? "opacity-50" : "" })}
                />
              </div>
            )}

            <div className="text-xs text-muted-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
              <strong>{t("factory-raw.important")}</strong> {t("factory-raw.undoRestoresTheExact")}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function HistoryPanelIntro() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div>
      <h2 className="text-sm font-semibold leading-tight flex items-center gap-2">
        <RotateCcw className="h-4 w-4 text-warning-soft-foreground" />
        {t("factory-raw.restoreSupplierRatesFrom")}
      </h2>
      <p className="text-xs text-muted-foreground leading-tight mt-0.5">
        {t("factory-raw.whenRecomputeSupplierRates")}
      </p>
    </div>
  );
}
