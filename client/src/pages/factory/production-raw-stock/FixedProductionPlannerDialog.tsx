import { ErrorText } from "@/components/error-help/ErrorText";
import { usePlannerColumns, PlannerColumns } from "./PlannerColumns";
import { PlannerToolbar } from "./PlannerToolbar";
import { useId, useState } from "react";
import { PlannerMixCostPreview } from "./PlannerMixCostPreview";
import { API } from "@/lib/api/endpoints";
import { PlannerTonnages, usePlannerTonnages } from "./PlannerTonnages";
import {
  allocationForTons,
  projectPlan,
  sumFixedProductionRows,
  type FixedProductionPlanTotals,
} from "./fixedProductionPlannerCalculations";
import { Calculator } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { NumericInput } from "@/components/ui/numeric-input";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/formatNumber";
import { FixedProductionPlannerImage } from "./FixedProductionPlannerImage";
import type { FixedProductionPlannerDialogProps } from "./FixedProductionPlannerDialogTypes";
import { useFixedProductionPlannerDialogState } from "./useFixedProductionPlannerDialogState";
import { TINTS } from "./rawStockTints";

function displayKg(value: number): string {
  return formatNumber(value, 3);
}

export function FixedProductionPlannerDialog(props: FixedProductionPlannerDialogProps) {
  const model = useFixedProductionPlannerDialogState(props);

  const [previewOpen, setPreviewOpen] = useState(false);
  const previewId = useId();
  const canPreview = model.recordChanges.canCreate("POST", API.factory.mixBatches.path);
  const previewReady =
    model.ready &&
    !model.pending &&
    !model.isManualRefreshing &&
    !props.rawStockLoading &&
    !props.rawStockError &&
    !props.suppliersError;
  const showPreview = previewOpen && canPreview && previewReady && model.open;
  const tonnages = usePlannerTonnages();
  const visibility = usePlannerColumns();
  const coverageTonnage = tonnages.selected;
  const rows = model.rows.map((row) => projectPlan(row, coverageTonnage));
  const totals = sumFixedProductionRows(rows);
  const columns: PlannerColumn[] = (
    [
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
      ...tonnages.tons.map((tons) =>
        tinted(
          {
            id: `allocation-${tons}`,
            header: model.tr("tonColumn", { tons }),
            numeric: true,
            footer: displayKg(allocationForTons(totals.allocation20, tons)),
            reportValue: (record) => displayKg(allocationForTons(record.allocation20, tons)),
            cell: (row) => {
              const kg = allocationForTons(row.allocation20, tons);
              if (model.locked || !model.recordChanges.allowed) return displayKg(kg);
              const edit = model.edits[row.id];
              return (
                <NumericInput
                  inputMode="decimal"
                  min="0"
                  step="0.001"
                  aria-label={model.tr("allocationLabel", { name: row.name, tons })}
                  data-testid={`fixed-production-${tons}t-${row.id}`}
                  className="ms-auto h-8 w-24 text-end font-mono"
                  value={edit?.tons === tons ? edit.raw : String(Math.round(kg * 1000) / 1000)}
                  placeholder="0"
                  onChange={(event) => model.editAllocation(row.id, tons, event.target.value)}
                  disabled={model.pending}
                />
              );
            },
          },
          tons === coverageTonnage ? "amber" : tons === 20 ? "blue" : "sky"
        )
      ),
      tinted(
        {
          id: "withOtw",
          header: model
            .tr("withOtw")
            .replace("17.5", String(coverageTonnage))
            .replace("17,5", String(coverageTonnage).replace(".", ",")),
          numeric: true,
          cell: (row) => row.withOtwDays.toFixed(2),
          reportValue: (record) => record.withOtwDays.toFixed(2),
          footer: totals.withOtwDays.toFixed(2),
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
          cell: (row) => row.withoutOtwDays.toFixed(2),
          reportValue: (record) => record.withoutOtwDays.toFixed(2),
          footer: totals.withoutOtwDays.toFixed(2),
        },
        "slate"
      ),
      tinted(
        {
          id: "containers",
          header: model.tr("containersToOrder"),
          numeric: true,
          cell: (row) => row.containersToOrder.toFixed(2),
          reportValue: (record) => record.containersToOrder.toFixed(2),
          footer: totals.containersToOrder.toFixed(2),
        },
        "lime"
      ),
    ] satisfies PlannerColumn[]
  ).filter((column) => !visibility.hidden.includes(column.id));

  return (
    <>
      <Dialog
        open={model.open}
        onOpenChange={(next) => {
          if (model.pending) return;
          if (!next) setPreviewOpen(false);
          model.onOpenChange(next);
        }}
      >
        <DialogContent className="flex max-h-[92vh] w-[98vw] max-w-[98vw] flex-col gap-3 overflow-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Calculator className="h-5 w-5 text-warning-soft-foreground" /> {model.tr("title")}
            </DialogTitle>
            <DialogDescription>{model.tr("description")}</DialogDescription>
          </DialogHeader>

          <PlannerToolbar
            model={model}
            preview={
              canPreview
                ? {
                    id: previewId,
                    open: showPreview,
                    ready: previewReady,
                    toggle: () => setPreviewOpen((open) => !open),
                  }
                : undefined
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <PlannerTonnages tr={model.tr} state={tonnages} />
            <PlannerColumns tr={model.tr} tons={tonnages.tons} state={visibility} />
          </div>
          {showPreview && (
            <PlannerMixCostPreview
              id={previewId}
              tons={coverageTonnage}
              rows={rows}
              rawStock={props.rawStock}
              suppliers={props.suppliers}
              tr={model.tr}
            />
          )}
          {model.planQuery.isError || model.otwQuery.isError || model.categoryQuery.isError || model.snapshotError ? (
            <ErrorText
              as="div"
              role="alert"
              className="rounded-md border border-destructive p-3 text-sm text-destructive"
            >
              {model.tr("loadError")}
            </ErrorText>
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
              minimumWidth={`${180 + columns.slice(1).reduce((width, col) => width + (col.id.startsWith("allocation-") ? 124 : 130), 0)}px`}
              wrapperClassName="min-h-0"
              emptyMessage={model.tr("noSuppliers")}
              columns={columns}
              rows={rows}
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
          columns={columns.flatMap(({ id, header, reportValue }) =>
            reportValue ? [{ id, header, value: reportValue }] : []
          )}
          originHeader={model.tr("origin")}
          rows={model.reportRows}
          coverageTons={coverageTonnage}
          dateLabel={model.reportDateLabel}
        />
      )}
    </>
  );
}

type PlannerRow = ReturnType<typeof useFixedProductionPlannerDialogState>["rows"][number];
type PlannerColumn = DataTableColumn<PlannerRow> & {
  header: string;
  reportValue?: (record: FixedProductionPlanTotals) => string;
};

function tinted(column: PlannerColumn, tint: keyof typeof TINTS): PlannerColumn {
  const [cell, head] = TINTS[tint];
  return { ...column, className: cell, headerClassName: head, footerClassName: cn(head, "font-bold") };
}

function kgColumn(
  id: string,
  header: string,
  read: (row: FixedProductionPlanTotals) => number,
  footer: string
): PlannerColumn {
  return {
    id,
    header,
    numeric: true,
    cell: (row) => displayKg(read(row)),
    reportValue: (record) => displayKg(read(record)),
    footer,
    footerClassName: "font-bold",
  };
}
