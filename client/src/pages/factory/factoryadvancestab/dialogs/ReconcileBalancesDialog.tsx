import { ViewUsd } from "@/components/ViewUsd";
/**
 * ReconcileBalancesDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useAdvancesModel } from "../advances/useAdvancesModel";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function ReconcileBalancesDialog({
  formatDate,
  reconcileMutation,
  reconcileOpen,
  reconcilePreview,
  reconcilePreviewLoading,
  reconcilePreviewFailed,
  refetchReconcilePreview,
  setReconcileOpen,
}: {
  formatDate: AdvancesModel["formatDate"];
  reconcileMutation: AdvancesModel["reconcileMutation"];
  reconcileOpen: AdvancesModel["reconcileOpen"];
  reconcilePreview: AdvancesModel["reconcilePreview"];
  reconcilePreviewLoading: AdvancesModel["reconcilePreviewLoading"];
  reconcilePreviewFailed: AdvancesModel["reconcilePreviewFailed"];
  refetchReconcilePreview: AdvancesModel["refetchReconcilePreview"];
  setReconcileOpen: AdvancesModel["setReconcileOpen"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  return (
    <Dialog open={reconcileOpen} onOpenChange={setReconcileOpen}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <ReconcileHeader />

        {reconcilePreviewLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("factory-payroll.calculatingPreview")}
          </div>
        ) : reconcilePreviewFailed ? (
          <ErrorState onAction={() => void refetchReconcilePreview()} actionLabel={t("factory-payroll.tryAgain")} />
        ) : !reconcilePreview ? null : (
          (() => {
            const dirty = reconcilePreview.changes.filter((c) => c.changed);
            const clean = reconcilePreview.changes.filter((c) => !c.changed);
            return (
              <div className="space-y-4">
                {/* Summary */}
                <ReconcilePreviewSummary
                  totalAdvances={reconcilePreview.totalAdvances}
                  dirtyCount={dirty.length}
                  cleanCount={clean.length}
                />

                {dirty.length === 0 ? (
                  <div className="py-6 text-center text-sm text-muted-foreground">
                    {t("factory-payroll.allBalancesAreAlready")}
                  </div>
                ) : (
                  <div className="border rounded-md overflow-hidden">
                    <ReconcileColumns />
                    <div className="divide-y">
                      {dirty.map((c) => (
                        <div
                          key={c.advanceId}
                          className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-4 px-4 py-2 text-sm items-center"
                          data-testid={`row-reconcile-preview-${c.advanceId}`}
                        >
                          <span className="font-medium">{c.workerName}</span>
                          <span className="text-muted-foreground text-end font-mono text-xs">
                            {c.advanceDate ? formatDate(c.advanceDate) : "—"}
                          </span>
                          <span className="font-mono text-end text-muted-foreground">
                            <ViewUsd value={c.originalAmount} />
                          </span>
                          <span className="font-mono text-end text-warning-soft-foreground">
                            <ViewUsd value={c.currentBalance} />
                          </span>
                          <span
                            className={`font-mono text-end font-semibold ${parseFloat(c.newBalance) === 0 ? "text-success-soft-foreground" : "text-foreground"}`}
                          >
                            <ViewUsd value={c.newBalance} />
                            {c.newFullyPaid && !c.currentFullyPaid && (
                              <span className="ms-1 text-xs text-success-soft-foreground">
                                {t("factory-payroll.paid3")}
                              </span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setReconcileOpen(false)} data-testid="button-cancel-reconcile">
            {t("factory-payroll.cancel")}
          </Button>
          {recordChanges.allowed && (
            <ReconcilingButton
              reconcileMutation={reconcileMutation}
              reconcilePreviewFailed={reconcilePreviewFailed}
              reconcilePreview={reconcilePreview}
            />
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReconcilingButton({
  reconcileMutation,
  reconcilePreviewFailed,
  reconcilePreview,
}: {
  reconcileMutation: AdvancesModel["reconcileMutation"];
  reconcilePreviewFailed: AdvancesModel["reconcilePreviewFailed"];
  reconcilePreview: AdvancesModel["reconcilePreview"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button
      onClick={() => reconcileMutation.mutate()}
      disabled={
        reconcileMutation.isPending || reconcilePreviewFailed || !reconcilePreview?.changes.some((c) => c.changed)
      }
      data-testid="button-confirm-reconcile"
    >
      {reconcileMutation.isPending ? (
        <>
          <Loader2 className="h-4 w-4 me-2 animate-spin" />
          {t("factory-payroll.reconciling")}
        </>
      ) : reconcilePreview?.changes.filter((c) => c.changed).length === 0 ? (
        t("factory-payroll.nothingToChange")
      ) : (
        t("factory-payroll.confirmUpdateRecords", {
          count: reconcilePreview?.changes.filter((c) => c.changed).length ?? 0,
        })
      )}
    </Button>
  );
}

function ReconcileHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("factory-payroll.reconcileAdvanceBalancesPrevie")}</DialogTitle>
      <DialogDescription>{t("factory-payroll.replaysAllPayrollDeductions")}</DialogDescription>
    </DialogHeader>
  );
}

function ReconcileColumns() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-4 px-4 py-2 text-xs font-medium text-muted-foreground bg-muted/20">
      <span>{t("factory-payroll.worker")}</span>
      <span className="text-end">{t("factory-payroll.date")}</span>
      <span className="text-end">{t("factory-payroll.original2")}</span>
      <span className="text-end">{t("factory-payroll.currentBalance2")}</span>
      <span className="text-end">{t("factory-payroll.newBalance")}</span>
    </div>
  );
}

function ReconcilePreviewSummary({
  totalAdvances,
  dirtyCount,
  cleanCount,
}: {
  totalAdvances: number;
  dirtyCount: number;
  cleanCount: number;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
      <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.totalAdvances")}</p>
        <p className="font-bold">{totalAdvances}</p>
      </div>
      <div className="rounded-md bg-warning-soft px-3 py-2 text-center">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.willChange")}</p>
        <p className="font-bold text-warning-soft-foreground">{dirtyCount}</p>
      </div>
      <div className="rounded-md bg-success-soft px-3 py-2 text-center">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.alreadyCorrect")}</p>
        <p className="font-bold text-success-soft-foreground">{cleanCount}</p>
      </div>
    </div>
  );
}
