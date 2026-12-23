import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useEffect, useState } from "react";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useDeductionsViewState } from "./useDeductionsViewState";
import { type DeductionState, AddDeductionDialog } from "./DeductionFormFields";

export function DeductionsView() {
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

  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(filtered.length / 100));
  const currentPage = Math.min(page, pageCount);
  useEffect(() => setPage(1), [filterWorker, filterStatus]);
  if (isError)
    return (
      <div role="alert" className="space-y-2 p-4">
        <p>{error?.message ?? "Complete deductions are unavailable."}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {uiLabel("retry")}
        </Button>
      </div>
    );
  if (isLoading) return <p role="status">Loading complete worker deductions…</p>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Pending Deductions</p>
            <p className="text-xl font-bold font-mono text-destructive">
              <ViewUsd value={pendingTotal} />
            </p>
            <p className="text-xs text-muted-foreground">{pendingCount} item(s) — applied at next payroll run</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {recordChanges.allowed && (
          <Button onClick={() => setAddOpen(true)} size="sm" data-testid="button-add-deduction">
            <Plus className="h-4 w-4 me-1" />
            Add Deduction
          </Button>
        )}
        <Select value={filterWorker} onValueChange={setFilterWorker}>
          <SelectTrigger className="w-48" aria-label="Worker" data-testid="select-filter-deduction-worker">
            <SelectValue placeholder="All workers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Workers</SelectItem>
            {workers.map((w) => (
              <SelectItem key={w.id} value={String(w.id)}>
                {w.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-36" aria-label="Status" data-testid="select-filter-deduction-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="pending">{uiLabel("pending")}</SelectItem>
            <SelectItem value="applied">Applied</SelectItem>
          </SelectContent>
        </Select>
        <RowsExportMenu
          title="Worker Deductions"
          rows={filtered}
          columns={[
            { header: "Worker", value: (d) => d.workerName },
            { header: "Date", value: (d) => formatDate(d.deductionDate) },
            { header: "Reason", value: (d) => d.reason },
            { header: "Amount (USD)", value: (d) => parseFloat(d.amount || "0"), type: "number" },
            { header: "Status", value: (d) => (d.applied ? "Applied" : "Pending") },
          ]}
          resource="factory.payroll"
          className="ms-auto"
          data-testid="button-export-deductions"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>{uiLabel("worker")}</TableHead>
                  <TableHead>{uiLabel("date")}</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-end">{uiLabel("amount")}</TableHead>
                  <TableHead>{uiLabel("status")}</TableHead>
                  <TableHead>
                    <span className="sr-only">{uiLabel("actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      Loading…
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      No deductions found
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.slice((currentPage - 1) * 100, currentPage * 100).map((d) => (
                    <TableRow key={d.id} data-testid={`row-deduction-${d.id}`}>
                      <TableCell className="font-medium" data-testid={`text-deduction-worker-${d.id}`}>
                        {d.workerName || "\u2014"}
                      </TableCell>
                      <TableCell data-testid={`text-deduction-date-${d.id}`}>{formatDate(d.deductionDate)}</TableCell>
                      <TableCell
                        className="text-muted-foreground max-w-[200px] truncate"
                        data-testid={`text-deduction-reason-${d.id}`}
                      >
                        {d.reason || "\u2014"}
                      </TableCell>
                      <TableCell
                        className="text-end font-mono text-destructive"
                        data-testid={`text-deduction-amount-${d.id}`}
                      >
                        <ViewUsd value={d.amount} />
                      </TableCell>
                      <TableCell>
                        <Badge variant={d.applied ? "secondary" : "outline"} className="text-xs">
                          {d.applied ? "Applied" : "Pending"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {recordChanges.allowed && !d.applied && (
                          <Button
                            aria-label="Delete"
                            size="icon"
                            variant="ghost"
                            onClick={() => setDeleteTarget(d)}
                            data-testid={`button-delete-deduction-${d.id}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {filtered.length} matching deductions · Page {currentPage} / {pageCount}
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
  return (
    <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
      <DialogContent data-testid="dialog-confirm-delete-deduction">
        <DialogHeader>
          <DialogTitle>Delete Deduction</DialogTitle>
          <DialogDescription>
            Delete the <ViewUsd value={deleteTarget?.amount} /> deduction for {deleteTarget?.workerName}? This cannot be
            undone.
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
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
