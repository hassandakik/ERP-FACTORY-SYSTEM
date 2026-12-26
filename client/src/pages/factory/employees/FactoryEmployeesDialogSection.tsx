// Extracted from ./FactoryEmployees.tsx to keep that module under the source-size cap.
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFactoryEmployeesState } from "./useFactoryEmployeesState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function FactoryEmployeesDialogSection({
  deactivateMutation,
  employees,
  endingContractEmployee,
  setEndingContractEmployee,
}: Pick<
  ReturnType<typeof useFactoryEmployeesState>,
  "deactivateMutation" | "employees" | "endingContractEmployee" | "setEndingContractEmployee"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Dialog
      open={!!endingContractEmployee}
      onOpenChange={(open) => {
        if (!open) setEndingContractEmployee(null);
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("factory-staff.endContract2")}</DialogTitle>
        </DialogHeader>
        {endingContractEmployee && (
          <EndingContractBalanceNotice employee={endingContractEmployee} employees={employees} />
        )}
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => setEndingContractEmployee(null)}
            disabled={deactivateMutation.isPending}
          >
            {t("factory-staff.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => endingContractEmployee && deactivateMutation.mutate(endingContractEmployee.id)}
            disabled={deactivateMutation.isPending}
            data-testid="button-confirm-end-contract"
          >
            {deactivateMutation.isPending ? t("factory-staff.ending") : t("factory-staff.endContractAnyway")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EndingContractBalanceNotice({
  employee,
  employees,
}: {
  employee: NonNullable<ReturnType<typeof useFactoryEmployeesState>["endingContractEmployee"]>;
  employees: ReturnType<typeof useFactoryEmployeesState>["employees"];
}) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const liveEmp = employees.find((e) => e.id === employee.id) ?? employee;
  const balance = parseFloat(liveEmp.currentBalance || "0");
  const fmtBal = (v: number) => formatUsd(v, 2);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {tNode("factory-staff.endingContractForThey", {
          firstName: (
            <span className="font-semibold text-foreground">
              {employee.firstName} {employee.lastName}
            </span>
          ),
        })}
      </p>
      {balance > 0 ? (
        <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 space-y-1.5">
          <div className="flex items-center gap-2 text-warning-soft-foreground font-medium text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {tNode("factory-staff.outstandingBalance2", { fmtBal: fmtBal(balance) })}
          </div>
          <p className="text-xs text-amber-700/80 dark:text-amber-400/80 leading-relaxed">
            {tNode("factory-staff.runningPayrollRecordsSalary", {
              em: <em>{t("factory-staff.earned2")}</em>,
              strong: <strong>{t("factory-staff.withdrawals")}</strong>,
              fmtBal: fmtBal(balance),
            })}
          </p>
        </div>
      ) : balance < 0 ? (
        <div className="rounded-md border border-destructive-soft-border bg-destructive-soft p-3 space-y-1.5">
          <div className="flex items-center gap-2 text-destructive-soft-foreground font-medium text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {tNode("factory-staff.employeeOwes", { fmtBal: fmtBal(Math.abs(balance)) })}
          </div>
          <p className="text-xs text-red-700/80 dark:text-red-400/80">
            {tNode("factory-staff.thisEmployeeHasA", { fmtBal: fmtBal(Math.abs(balance)) })}
          </p>
        </div>
      ) : (
        <div className="rounded-md border border-success-soft-border bg-success-soft p-3 flex items-center gap-2 text-success-soft-foreground text-sm font-medium">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {t("factory-staff.balanceIsClearSafe")}
        </div>
      )}
    </div>
  );
}
