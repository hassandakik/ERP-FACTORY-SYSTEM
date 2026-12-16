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
import { TINTS } from "./rawStockTints";

function displayKg(value: number): string {
  return formatNumber(value, 3);
}

export function FixedProductionPlannerDialog(props: FixedProductionPlannerDialogProps) {
  const model = useFixedProductionPlannerDialogState(props);

  const [coverageTonnage, setCoverageTonnage] = useState<15 | 17.5 | 20>(17.5);
  const coverageAllocation = (row: (typeof model.rows)[number]) =>
    coverageTonnage === 15 ? row.allocation15 : coverageTonnage === 20 ? row.allocation20 : row.allocation175;
  const coverageDays = (stockKg: number, row: (typeof model.rows)[number]) => {
    const daily = coverageAllocation(row);
    return daily > 0 ? (stockKg / daily).toFixed(2) : "0.00";
  };

  return (
    <>
      <Dialog
        open={model.open}
        onOpenChange={(next) => {
          if (!model.pending) model.onOpenChange(next);
        }}
      >
        <DialogContent className="flex max-h-[92vh] w-[98vw] max-w-[1680px] flex-col gap-3 overflow-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Calculator className="h-5 w-5 text-warning-soft-foreground" /> {model.tr("title")}
            </DialogTitle>
            <DialogDescription>{model.tr("description")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {model.locked ? (
                <Lock className="h-4 w-4 text-warning-soft-foreground" />
              ) : (
                <LockOpen className="h-4 w-4 text-success-soft-foreground" />
              )}
              <span className="font-semibold">
                {model.locked ? model.tr("savedAndLocked") : model.tr("unlockedForEditing")}
              </span>
              {model.planQuery.data?.updatedAt && (
                <span className="text-muted-foreground">
                  {model.tr("lastSaved", { date: new Date(model.planQuery.data.updatedAt).toLocaleString() })}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ExportButton
                variant="outline"
                size="sm"
                className="gap-1.5"
                label={model.tr("downloadPng")}
                disabled={!model.ready || !model.locked || model.reportRows.length === 0 || model.pending}
                onClick={() => {
                  void model.downloadImage();
                }}
                data-testid="button-fixed-production-download-image"
              />
              {model.recordChanges.allowed && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={!model.ready || !model.locked || model.reportRows.length === 0 || model.pending}
                  onClick={() => model.whatsappMutation.mutate()}
                  data-testid="button-fixed-production-send-whatsapp"
                >
                  {model.whatsappMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MessageCircle className="h-3.5 w-3.5" />
                  )}
                  {model.whatsappMutation.isPending ? model.tr("sending") : model.tr("sendWhatsapp")}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (model.hasEdits) model.setHasEdits(false);
                  model.setIsManualRefreshing(true);
                  void (async () => {
                    try {
                      await Promise.all([
                        queryClient.refetchQueries({ queryKey: [API.factory.rawStock.path], exact: true }),
                        queryClient.refetchQueries({ queryKey: [API.factory.suppliers.path], exact: true }),
                        model.planQuery.refetch(),
                        model.otwQuery.refetch(),
                        model.categoryQuery.refetch(),
                      ]);
                      const latestStock = queryClient.getQueryData<RawStockRow[]>([API.factory.rawStock.path]);
                      const latestSuppliers = queryClient.getQueryData<OffloadSupplierOption[]>([
                        API.factory.suppliers.path,
                      ]);
                      if (latestStock) model.setStockSnapshot(latestStock);
                      if (latestSuppliers) model.setSupplierSnapshot(latestSuppliers);
                    } finally {
                      model.setIsManualRefreshing(false);
                    }
                  })();
                }}
                disabled={model.pending || model.isManualRefreshing}
                className="gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${model.isManualRefreshing ? "animate-spin" : ""}`} />{" "}
                {model.tr("refresh")}
              </Button>
              {!model.recordChanges.allowed ? null : model.locked ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={!model.ready || model.pending}
                  onClick={() => model.unlockMutation.mutate()}
                >
                  <LockOpen className="h-3.5 w-3.5" />{" "}
                  {model.unlockMutation.isPending ? model.tr("unlocking") : model.tr("unlockToEdit")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="gap-1.5"
                  disabled={!model.ready || model.pending}
                  onClick={model.saveAndLock}
                >
                  <Save className="h-3.5 w-3.5" />{" "}
                  {model.saveMutation.isPending ? model.tr("saving") : model.tr("saveAndLock")}
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="fixed-production-coverage-column" className="font-medium">
              Coverage calculated for:
            </label>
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
            <span className="text-muted-foreground">
              With OTW and Without OTW update for the chosen tonnage. Edit allocations in 20 tons.
            </span>
          </div>
          {model.planQuery.isError || model.otwQuery.isError || model.categoryQuery.isError || model.snapshotError ? (
            <div role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
              {model.tr("loadError")}
            </div>
          ) : null}
          {!model.ready &&
          !model.planQuery.isError &&
          !model.otwQuery.isError &&
          !model.categoryQuery.isError &&
          !model.snapshotError ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{model.tr("loading")}</p>
          ) : (
            <DataTable
              className="tabular-nums"
              minimumWidth="1470px"
              wrapperClassName="min-h-0"
              emptyMessage={model.tr("noSuppliers")}
              columns={[
                {
                  id: "origin",
                  header: model.tr("origin"),
                  className: "font-medium",
                  cell: (row) => row.name,
                  footer: model.tr("planFor"),
                },
                kgColumn("inHand", model.tr("inHand"), (row) => row.inHand, displayKg(model.totals.inHand)),
                kgColumn("otw", model.tr("otw"), (row) => row.otw, displayKg(model.totals.otw)),
                {
                  ...kgColumn("total", model.tr("total"), (row) => row.total, displayKg(model.totals.total)),
                  className: "font-semibold",
                },
                tinted(
                  kgColumn(
                    "a15",
                    model.tr("fifteenTons"),
                    (row) => row.allocation15,
                    displayKg(model.totals.allocation15)
                  ),
                  "sky"
                ),
                tinted(
                  kgColumn(
                    "a175",
                    model.tr("seventeenTons"),
                    (row) => row.allocation175,
                    displayKg(model.totals.allocation175)
                  ),
                  "blue"
                ),
                tinted(
                  {
                    id: "a20",
                    header: model.tr("twentyTons"),
                    numeric: true,
                    footer: displayKg(model.totals.allocation20),
                    cell: (row) =>
                      model.locked || !model.recordChanges.allowed ? (
                        <span className="font-semibold">{displayKg(row.allocation20)}</span>
                      ) : (
                        <NumericInput
                          inputMode="decimal"
                          min="0"
                          step="0.001"
                          aria-label={model.tr("allocationLabel", { name: row.name })}
                          data-testid={`fixed-production-20t-${row.id}`}
                          className="ms-auto h-8 w-32 text-end font-mono"
                          value={model.inputs[row.id] ?? ""}
                          placeholder="0"
                          onChange={(event) => {
                            model.setInputs((prev) => ({ ...prev, [row.id]: event.target.value }));
                            model.setHasEdits(true);
                          }}
                          disabled={model.pending}
                        />
                      ),
                  },
                  "amber"
                ),
                tinted(
                  {
                    id: "withOtw",
                    header: model
                      .tr("withOtw")
                      .replace("17.5", String(coverageTonnage))
                      .replace("17,5", String(coverageTonnage).replace(".", ",")),
                    numeric: true,
                    cell: (row) => coverageDays(row.total, row),
                    footer: model.rows.reduce((sum, row) => sum + Number(coverageDays(row.total, row)), 0).toFixed(2),
                  },
                  "emerald"
                ),
                tinted(
                  {
                    id: "withoutOtw",
                    header: model
                      .tr("withoutOtw")
                      .replace("17.5", String(coverageTonnage))
                      .replace("17,5", String(coverageTonnage).replace(".", ",")),
                    numeric: true,
                    cell: (row) => coverageDays(row.inHand, row),
                    footer: model.rows.reduce((sum, row) => sum + Number(coverageDays(row.inHand, row)), 0).toFixed(2),
                  },
                  "slate"
                ),
                tinted(
                  {
                    id: "containers",
                    header: model.tr("containersToOrder"),
                    numeric: true,
                    cell: (row) => row.containersToOrder.toFixed(2),
                    footer: model.totals.containersToOrder.toFixed(2),
                  },
                  "lime"
                ),
              ]}
              rows={model.rows}
              rowKey={(row) => row.id}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{model.tr("footerFormula").replace(/17[.,]5/g, String(coverageTonnage))}</span>
            <span className="font-semibold">
              {model.tr("allocationTotal", { kg: displayKg(model.totals.allocation20) })}
            </span>
          </div>
        </DialogContent>
      </Dialog>
      {/* Capture outside DialogContent: its overflow-hidden/transform would clip the image. */}
      {model.open && (
        <FixedProductionPlannerImage
          reportRef={model.reportRef}
          rows={model.reportRows}
          totals={model.reportTotals}
          dateLabel={model.reportDateLabel}
        />
      )}
    </>
  );
}

type PlannerRow = ReturnType<typeof useFixedProductionPlannerDialogState>["rows"][number];
type PlannerColumn = DataTableColumn<PlannerRow>;

function tinted(column: PlannerColumn, tint: keyof typeof TINTS): PlannerColumn {
  const [cell, head] = TINTS[tint];
  return { ...column, className: cell, headerClassName: head, footerClassName: cn(head, "font-bold") };
}

function kgColumn(id: string, header: string, read: (row: PlannerRow) => number, footer: string): PlannerColumn {
  return { id, header, numeric: true, cell: (row) => displayKg(read(row)), footer, footerClassName: "font-bold" };
}
