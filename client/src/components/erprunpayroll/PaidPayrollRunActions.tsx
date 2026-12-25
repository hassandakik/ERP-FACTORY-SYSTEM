import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClosedPayrollCorrection } from "./ClosedPayrollCorrection";
import type { LedgerAccount, PayrollRun } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

type PaidPayrollRunActionsProps = {
  run: PayrollRun;
  canChangeExistingRecords: boolean;
  cashAccounts: LedgerAccount[];
  setUndoRunId: (id: number) => void;
};

/** Closed-payroll correction and undo buttons for a payroll history row. */
export function PaidPayrollRunActions({
  run,
  canChangeExistingRecords,
  cashAccounts,
  setUndoRunId,
}: PaidPayrollRunActionsProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const correction = run.managementCorrection;
  return (
    <>
      {canChangeExistingRecords && correction?.available && (
        <ClosedPayrollCorrection run={run} cashAccounts={cashAccounts} />
      )}
      {canChangeExistingRecords && run.status === "PAID" && !correction?.locked && !correction?.revision && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setUndoRunId(run.id)}
          className="text-destructive"
          title={t("payroll.undoPayrollReverses")}
          data-testid={`button-undo-run-${run.id}`}
        >
          <RotateCcw className="h-4 w-4" />
        </Button>
      )}
    </>
  );
}
