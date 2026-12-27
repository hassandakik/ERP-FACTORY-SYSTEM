// Extracted from ./PayrollPaymentDialogs.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function PayrollRepairLedgerDialog({
  repairOpen,
  setRepairOpen,
  repairResult,
  repairMutation,
}: {
  repairOpen: boolean;
  setRepairOpen: Dispatch<SetStateAction<boolean>>;
  repairResult: { deletedPayrollVouchers: number; deletedAdvanceVouchers: number; total: number } | null;
  repairMutation: UseMutationResult<
    { deletedPayrollVouchers: number; deletedAdvanceVouchers: number; total: number; message: string },
    ClientErrorLike,
    void,
    unknown
  >;
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Dialog
      open={repairOpen}
      onOpenChange={(open) => {
        if (!open) setRepairOpen(false);
      }}
    >
      <DialogContent data-testid="dialog-repair-ledger">
        <RepairLedgerDialogHeader />

        {repairResult && (
          <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-1">
            <p className="font-medium text-foreground">{t("factory-payroll.repairComplete")}</p>
            <p className="text-muted-foreground">
              {tNode("factory-payroll.payrollPaymentVouchersRemoved", {
                deletedPayrollVouchers: (
                  <span className="font-semibold text-foreground">{repairResult.deletedPayrollVouchers}</span>
                ),
              })}
            </p>
            <p className="text-muted-foreground">
              {tNode("factory-payroll.advancePaymentVouchersRemoved", {
                deletedAdvanceVouchers: (
                  <span className="font-semibold text-foreground">{repairResult.deletedAdvanceVouchers}</span>
                ),
              })}
            </p>
            <p className="text-muted-foreground">
              {tNode("factory-payroll.totalRemoved", {
                total: <span className="font-semibold text-foreground">{repairResult.total}</span>,
              })}
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setRepairOpen(false)}>
            {repairResult ? t("factory-payroll.close") : t("factory-payroll.cancel")}
          </Button>
          {!repairResult && (
            <Button
              onClick={() => repairMutation.mutate()}
              disabled={repairMutation.isPending}
              data-testid="button-confirm-repair"
            >
              {repairMutation.isPending ? t("factory-payroll.scanningRepairing") : t("factory-payroll.runRepair")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RepairLedgerDialogHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />
        {t("factory-payroll.repairLedger")}
      </DialogTitle>
      <DialogDescription>{t("factory-payroll.thisScansForPayment")}</DialogDescription>
    </DialogHeader>
  );
}
