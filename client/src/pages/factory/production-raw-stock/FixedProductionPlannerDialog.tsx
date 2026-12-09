import { useState } from "react";
import { Calculator, Loader2, Lock, LockOpen, MessageCircle, RefreshCw, Save } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { NumericInput } from "@/components/ui/numeric-input";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/formatNumber";
import { queryClient } from "@/lib/queryClient";
import type { RawStockRow } from "./RawStockTable";
import type { OffloadSupplierOption } from "./offloadDialogTypes";
import { FixedProductionPlannerImage } from "./FixedProductionPlannerImage";
import { ExportButton } from "@/components/export/ReportExportMenu";
import type { FixedProductionPlannerDialogProps } from "./FixedProductionPlannerDialogTypes";
import { useFixedProductionPlannerDialogState } from "./useFixedProductionPlannerDialogState";
import { API } from "@/lib/api/endpoints";

function displayKg(value: number): string {
  return formatNumber(value, 3);
}

export function FixedProductionPlannerDialog(props: FixedProductionPlannerDialogProps) {
  const {
    categoryQuery,
    downloadImage,
    hasEdits,
    inputs,
    isManualRefreshing,
    locked,
    onOpenChange,
    open,
    otwQuery,
    pending,
    planQuery,
    ready,
    recordChanges,
    reportDateLabel,
    reportRef,
    reportRows,
    reportTotals,
    rows,
    saveAndLock,
    saveMutation,
    setHasEdits,
    setInputs,
    setIsManualRefreshing,
    setStockSnapshot,
    setSupplierSnapshot,
    snapshotError,
    totals,
    tr,
    unlockMutation,
    whatsappMutation,
  } = useFixedProductionPlannerDialogState(props);

  const [coverageTonnage, setCoverageTonnage] = useState<15 | 17.5 | 20>(17.5);
  const coverageAllocation = (row: (typeof rows)[number]) =>
    coverageTonnage === 15 ? row.allocation15 :
    coverageTonnage === 20 ? row.allocation20 : row.allocation175;
  const coverageDays = (stockKg: number, row: (typeof rows)[number]) => {
    const daily = coverageAllocation(row);
    return daily > 0 ? (stockKg / daily).toFixed(2) : "0.00";
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) onOpenChange(next);
        }}
      >
        <DialogContent className="flex max-h-[92vh] w-[98vw] max-w-[1680px] flex-col gap-3 overflow-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Calculator className="h-5 w-5 text-warning-soft-foreground" /> {tr("title")}
            </DialogTitle>
            <DialogDescription>{tr("description")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {locked ? <Lock className="h-4 w-4 text-warning-soft-foreground" /> : <LockOpen className="h-4 w-4 text-success-soft-foreground" />}
              <span className="font-semibold">{locked ? tr("savedAndLocked") : tr("unlockedForEditing")}</span>
              {planQuery.data?.updatedAt && (
                <span className="text-muted-foreground">
                  {tr("lastSaved", { date: new Date(planQuery.data.updatedAt).toLocaleString() })}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ExportButton
                variant="outline"
                size="sm"
                className="gap-1.5"
                label={tr("downloadPng")}
                disabled={!ready || !locked || reportRows.length === 0 || pending}
                onClick={() => {
                  void downloadImage();
                }}
                data-testid="button-fixed-production-download-image"
              />
              {recordChanges.allowed && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={!ready || !locked || reportRows.length === 0 || pending}
                  onClick={() => whatsappMutation.mutate()}
                  data-testid="button-fixed-production-send-whatsapp"
                >
                  {whatsappMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MessageCircle className="h-3.5 w-3.5" />
                  )}
                  {whatsappMutation.isPending ? tr("sending") : tr("sendWhatsapp")}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (hasEdits) setHasEdits(false);
                  setIsManualRefreshing(true);
                  void (async () => {
                    try {
                      await Promise.all([
                        queryClient.refetchQueries({ queryKey: [API.factory.rawStock.path], exact: true }),
                        queryClient.refetchQueries({ queryKey: [API.factory.suppliers.path], exact: true }),
                        planQuery.refetch(),
                        otwQuery.refetch(),
                        categoryQuery.refetch(),
                      ]);
                      const latestStock = queryClient.getQueryData<RawStockRow[]>([API.factory.rawStock.path]);
                      const latestSuppliers = queryClient.getQueryData<OffloadSupplierOption[]>([
                        API.factory.suppliers.path,
                      ]);
                      if (latestStock) setStockSnapshot(latestStock);
                      if (latestSuppliers) setSupplierSnapshot(latestSuppliers);
                    } finally {
                      setIsManualRefreshing(false);
                    }
                  })();
                }}
                disabled={pending || isManualRefreshing}
                className="gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isManualRefreshing ? "animate-spin" : ""}`} /> {tr("refresh")}
              </Button>
              {!recordChanges.allowed ? null : locked ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={!ready || pending}
                  onClick={() => unlockMutation.mutate()}
                >
                  <LockOpen className="h-3.5 w-3.5" /> {unlockMutation.isPending ? tr("unlocking") : tr("unlockToEdit")}
                </Button>
              ) : (
                <Button size="sm" className="gap-1.5" disabled={!ready || pending} onClick={saveAndLock}>
                  <Save className="h-3.5 w-3.5" /> {saveMutation.isPending ? tr("saving") : tr("saveAndLock")}
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="fixed-production-coverage-column" className="font-medium">Coverage calculated for:</label>
            <select
              id="fixed-production-coverage-column"
              data-testid="fixed-production-coverage-column"
              className="rounded-md border bg-background px-3 py-2"
              value={coverageTonnage}
              onChange={(event) => setCoverageTonnage(Number(event.target.value) as 15 | 17.5 | 20)}
            >
              <option value="15">15 tons (kg)</option>
              <option value="17.5">17.5 tons (kg)</option>
              <option value="20">20 tons (kg)</option>
            </select>
            <span className="text-muted-foreground">With OTW and Without OTW update for the chosen tonnage. Edit allocations in 20 tons.</span>
          </div>
          {planQuery.isError || otwQuery.isError || categoryQuery.isError || snapshotError ? (
            <div role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
              {tr("loadError")}
            </div>
          ) : null}
          {!ready && !planQuery.isError && !otwQuery.isError && !categoryQuery.isError && !snapshotError ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{tr("loading")}</p>
          ) : (
            <DataTable
              className="tabular-nums"
              minimumWidth="1470px"
              wrapperClassName="min-h-0"
              emptyMessage={tr("noSuppliers")}
              columns={[
                { id: "origin", header: tr("origin"), className: "font-medium", cell: (row) => row.name, footer: tr("planFor") },
                kgColumn("inHand", tr("inHand"), (row) => row.inHand, displayKg(totals.inHand)),
                kgColumn("otw", tr("otw"), (row) => row.otw, displayKg(totals.otw)),
                { ...kgColumn("total", tr("total"), (row) => row.total, displayKg(totals.total)), className: "font-semibold" },
                tinted(kgColumn("a15", tr("fifteenTons"), (row) => row.allocation15, displayKg(totals.allocation15)), "sky"),
                tinted(kgColumn("a175", tr("seventeenTons"), (row) => row.allocation175, displayKg(totals.allocation175)), "blue"),
                tinted(
                  {
                    id: "a20",
                    header: tr("twentyTons"),
                    numeric: true,
                    footer: displayKg(totals.allocation20),
                    cell: (row) =>
                      locked || !recordChanges.allowed ? (
                        <span className="font-semibold">{displayKg(row.allocation20)}</span>
                      ) : (
                        <NumericInput
                          inputMode="decimal"
                          min="0"
                          step="0.001"
                          aria-label={tr("allocationLabel", { name: row.name })}
                          data-testid={`fixed-production-20t-${row.id}`}
                          className="ml-auto h-8 w-32 text-right font-mono"
                          value={inputs[row.id] ?? ""}
                          placeholder="0"
                          onChange={(event) => {
                            setInputs((prev) => ({ ...prev, [row.id]: event.target.value }));
                            setHasEdits(true);
                          }}
                          disabled={pending}
                        />
                      ),
                  },
                  "amber"
                ),
                tinted(
                  {
                    id: "withOtw",
                    header: tr("withOtw").replace("17.5", String(coverageTonnage)).replace("17,5", String(coverageTonnage).replace(".", ",")),
                    numeric: true,
                    cell: (row) => coverageDays(row.total, row),
                    footer: rows.reduce((sum, row) => sum + Number(coverageDays(row.total, row)), 0).toFixed(2),
                  },
                  "emerald"
                ),
                tinted(
                  {
                    id: "withoutOtw",
                    header: tr("withoutOtw").replace("17.5", String(coverageTonnage)).replace("17,5", String(coverageTonnage).replace(".", ",")),
                    numeric: true,
                    cell: (row) => coverageDays(row.inHand, row),
                    footer: rows.reduce((sum, row) => sum + Number(coverageDays(row.inHand, row)), 0).toFixed(2),
                  },
                  "slate"
                ),
                tinted(
                  {
                    id: "containers",
                    header: tr("containersToOrder"),
                    numeric: true,
                    cell: (row) => row.containersToOrder.toFixed(2),
                    footer: totals.containersToOrder.toFixed(2),
                  },
                  "lime"
                ),
              ]}
              rows={rows}
              rowKey={(row) => row.id}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{tr("footerFormula").replace(/17[.,]5/g, String(coverageTonnage))}</span>
            <span className="font-semibold">{tr("allocationTotal", { kg: displayKg(totals.allocation20) })}</span>
          </div>
        </DialogContent>
      </Dialog>
      {/* Capture outside DialogContent: its overflow-hidden/transform would clip the image. */}
      {open && (
        <FixedProductionPlannerImage
          reportRef={reportRef}
          rows={reportRows}
          totals={reportTotals}
          dateLabel={reportDateLabel}
        />
      )}
    </>
  );
}

type PlannerRow = ReturnType<typeof useFixedProductionPlannerDialogState>["rows"][number];
type PlannerColumn = DataTableColumn<PlannerRow>;
const TINTS = {
  sky: ["bg-sky-500/5", "bg-sky-500/10"],
  blue: ["bg-blue-500/5", "bg-blue-500/10"],
  amber: ["bg-warning-soft", "bg-warning-soft"],
  emerald: ["bg-success-soft", "bg-success-soft"],
  slate: ["bg-muted", "bg-muted"],
  lime: ["bg-lime-500/5", "bg-lime-500/10"],
} as const;

function tinted(column: PlannerColumn, tint: keyof typeof TINTS): PlannerColumn {
  const [cell, head] = TINTS[tint];
  return { ...column, className: cell, headerClassName: head, footerClassName: cn(head, "font-bold") };
}

function kgColumn(id: string, header: string, read: (row: PlannerRow) => number, footer: string): PlannerColumn {
  return { id, header, numeric: true, cell: (row) => displayKg(read(row)), footer, footerClassName: "font-bold" };
}
