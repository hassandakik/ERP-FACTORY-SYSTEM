import type { DeductionRecord } from "@/pages/factory/factoryadvancestab/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { ViewUsd } from "@/components/ViewUsd";
/**
 * DeductionsView — extracted sub-component.
 *
 * Extracted from FactoryAdvancesTab.tsx during the Phase 4 god-file split.
 */
import { Plus, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";

import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useDeductionsViewState } from "./useDeductionsViewState";
import { type DeductionState, AddDeductionDialog } from "./DeductionFormFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, FactoryPayrollMessage, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { sumRows } from "@/lib/sumRows";

const WORKER_COLUMN: DataTableColumn<DeductionRecord> = {
  id: "worker",
  header: uiLabel("worker"),
  className: "font-medium",
  cellProps: (d) => ({ "data-testid": `text-deduction-worker-${d.id}` }),
  cell: (d) => d.workerName || "\u2014",
};

type FormatDate = (value: string) => string;

const dateColumn = (formatDate: FormatDate): DataTableColumn<DeductionRecord> => ({
  id: "date",
  header: uiLabel("date"),
  cellProps: (d) => ({ "data-testid": `text-deduction-date-${d.id}` }),
  cell: (d) => formatDate(d.deductionDate),
});

const REASON_TO_STATUS_COLUMNS: DataTableColumn<DeductionRecord>[] = [
  {
    id: "reason",
    header: <FactoryPayrollMessage k="factory-payroll.reason" />,
    className: "text-muted-foreground max-w-[200px] truncate",
    cellProps: (d) => ({ "data-testid": `text-deduction-reason-${d.id}` }),
    cell: (d) => d.reason || "\u2014",
  },
  {
    id: "amount",
    header: uiLabel("amount"),
    numeric: true,
    className: "font-mono text-destructive",
    cellProps: (d) => ({ "data-testid": `text-deduction-amount-${d.id}` }),
    cell: (d) => <ViewUsd value={d.amount} />,
    total: (rows) => <ViewUsd value={sumRows(rows, (d) => d.amount)} />,
  },
  {
    id: "status",
    header: uiLabel("status"),
    cell: (d) => (
      <Badge variant={d.applied ? "secondary" : "outline"} className="text-xs">
        {d.applied ? (
          <FactoryPayrollMessage k="factory-payroll.applied" />
        ) : (
          <FactoryPayrollMessage k="factory-payroll.pending3" />
        )}
      </Badge>
    ),
  },
];

export function DeductionsView() {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const {
    recordChanges,
    formatDate,
    setAddOpen,
    addOpen,
    setDeleteTarget,
    deleteTarget,
    filterWorker,
    setFilterWorker,
    filterStatus,
    setFilterStatus,
    form,
    setForm,
    workers,
    isLoading,
    isError,
    error,
    refetch,
    createMutation,
    deleteMutation,
    filtered,
    pendingTotal,
    pendingCount,
  } = useDeductionsViewState();

  const paging = useClientTablePagination(filtered.length, 100, `${filterWorker}|${filterStatus}`);
  const { page: currentPage, setPage, totalPages: pageCount } = paging;
  if (isError)
    return (
      <div role="alert" className="space-y-2 p-4">
        <p>{error?.message ?? t("factory-payroll.completeDeductionsAreUnavailab")}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {uiLabel("retry")}
        </Button>
      </div>
    );
  if (isLoading) return <p role="status">{t("factory-payroll.loadingCompleteWorkerDeduction")}</p>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{t("factory-payroll.pendingDeductions")}</p>
            <p className="text-xl font-bold font-mono text-destructive">
              <ViewUsd value={pendingTotal} />
            </p>
            <p className="text-xs text-muted-foreground">{tNode("factory-payroll.itemSAppliedAt", { pendingCount })}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {recordChanges.allowed && (
          <Button onClick={() => setAddOpen(true)} size="sm" data-testid="button-add-deduction">
            <Plus className="h-4 w-4 me-1" />
            {t("factory-payroll.addDeduction")}
          </Button>
        )}
        <Select value={filterWorker} onValueChange={setFilterWorker}>
          <SelectTrigger
            className="w-48"
            aria-label={t("factory-payroll.worker")}
            data-testid="select-filter-deduction-worker"
          >
            <SelectValue placeholder={t("factory-payroll.allWorkers2")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-payroll.allWorkers")}</SelectItem>
            {workers.map((w) => (
              <SelectItem key={w.id} value={String(w.id)}>
                {w.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger
            className="w-36"
            aria-label={t("factory-payroll.status")}
            data-testid="select-filter-deduction-status"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-payroll.all")}</SelectItem>
            <SelectItem value="pending">{uiLabel("pending")}</SelectItem>
            <SelectItem value="applied">{t("factory-payroll.applied")}</SelectItem>
          </SelectContent>
        </Select>
        <RowsExportMenu
          title={t("factory-payroll.workerDeductions")}
          rows={filtered}
          columns={[
            { header: t("factory-payroll.worker"), value: (d) => d.workerName },
            { header: t("factory-payroll.date"), value: (d) => formatDate(d.deductionDate) },
            { header: t("factory-payroll.reason"), value: (d) => d.reason },
            { header: t("factory-payroll.amountUsd"), value: (d) => parseFloat(d.amount || "0"), type: "number" },
            {
              header: t("factory-payroll.status"),
              value: (d) => (d.applied ? t("factory-payroll.applied") : t("factory-payroll.pending3")),
            },
          ]}
          resource="factory.payroll"
          className="ms-auto"
          data-testid="button-export-deductions"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <DataTable
              columns={[
                WORKER_COLUMN,
                dateColumn(formatDate),
                ...REASON_TO_STATUS_COLUMNS,
                {
                  id: "actions",
                  header: <span className="sr-only">{uiLabel("actions")}</span>,
                  cell: (d) =>
                    recordChanges.allowed &&
                    !d.applied && (
                      <Button
                        aria-label={t("factory-payroll.delete")}
                        size="icon"
                        variant="ghost"
                        onClick={() => setDeleteTarget(d)}
                        data-testid={`button-delete-deduction-${d.id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ),
                },
              ]}
              rows={paging.paginate(filtered)}
              totalRows={filtered}
              rowKey={(d) => d.id}
              loading={isLoading}
              loadingMessage={factoryPayrollText("factory-payroll.loading2")}
              emptyMessage={t("factory-payroll.noDeductionsFound")}
              rowProps={(d) => ({ "data-testid": `row-deduction-${d.id}` })}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {tNode("factory-payroll.matchingDeductionsPage", { count: filtered.length, currentPage, pageCount })}
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
            {uiLabel("previous")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={currentPage >= pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            {uiLabel("next")}
          </Button>
        </div>
      </div>

      <AddDeductionDialog {...{ addOpen, setAddOpen, form, setForm, workers, createMutation }} />
      <DeleteDeductionDialog {...{ deleteTarget, setDeleteTarget, deleteMutation }} />
    </div>
  );
}

function DeleteDeductionDialog({
  deleteTarget,
  setDeleteTarget,
  deleteMutation,
}: Pick<DeductionState, "deleteTarget" | "setDeleteTarget" | "deleteMutation">) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
      <DialogContent data-testid="dialog-confirm-delete-deduction">
        <DialogHeader>
          <DialogTitle>{t("factory-payroll.deleteDeduction")}</DialogTitle>
          <DialogDescription>
            {t("factory-payroll.deleteThe")} <ViewUsd value={deleteTarget?.amount} />{" "}
            {tNode("factory-payroll.deductionForThisCannot", { workerName: deleteTarget?.workerName })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            {uiLabel("cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() =>
              deleteTarget && deleteMutation.mutate({ workerId: deleteTarget.workerId, id: deleteTarget.id })
            }
            disabled={deleteMutation.isPending}
            data-testid="button-confirm-delete-deduction"
          >
            {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin me-2" />}
            {t("factory-payroll.delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
