// Extracted from ./BulkBonusDialog.tsx
import type { PayrollMutation } from "./payrollContracts";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import type { BulkBonusController } from "./useBulkBonus";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** Go back, print, or post the bonuses. */
function BulkBonusReviewActions({
  setBulkBonusStep,
  handlePrintBulkBonus,
  bulkBonusMutation,
}: {
  setBulkBonusStep: (step: "edit" | "preview") => void;
  handlePrintBulkBonus: () => void;
  bulkBonusMutation: PayrollMutation;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={() => setBulkBonusStep("edit")} data-testid="button-back-bulk-bonus">
        {t("payroll.back")}
      </Button>
      <Button variant="outline" onClick={handlePrintBulkBonus} data-testid="button-print-bulk-bonus">
        <Printer className="h-4 w-4 me-2" />
        {t("payroll.print")}
      </Button>
      <Button
        onClick={() => bulkBonusMutation.mutate()}
        disabled={bulkBonusMutation.isPending}
        data-testid="button-confirm-bulk-bonus"
      >
        {bulkBonusMutation.isPending ? t("payroll.processing") : t("payroll.confirmDeposit")}
      </Button>
    </div>
  );
}

export function BulkBonusReviewStep({
  bonus,
  employeeStaff,
  formatAmount,
}: {
  bonus: BulkBonusController;
  employeeStaff: BulkDialogsProps["employeeStaff"];
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const {
    bulkBonusAmounts,
    pendingBonuses,
    bulkBonusNotes,
    bulkBonusDate,
    setBulkBonusStep,
    handlePrintBulkBonus,
    bulkBonusMutation,
  } = bonus;
  return (
    <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
      <div className="border rounded-md flex-1 overflow-hidden">
        <div className="max-h-[420px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          <DataTable
            columns={[
              {
                id: "employee",
                header: t("payroll.employeeLabel"),
                className: "font-medium",
                cell: (emp) => (
                  <>
                    {emp.firstName} {emp.lastName}
                  </>
                ),
              },
              {
                id: "description",
                header: t("payroll.description"),
                className: "max-w-[200px] truncate text-sm text-muted-foreground",
                cell: (emp) => pendingBonuses[emp.id]?.description || bulkBonusNotes || t("payroll.bonus"),
              },
              {
                id: "amount",
                header: t("payroll.amount"),
                numeric: true,
                className: "font-mono font-semibold",
                cell: (emp) => formatAmount(parseFloat(bulkBonusAmounts[emp.id] || "0")),
              },
            ]}
            rows={employeeStaff.filter((emp) => parseFloat(bulkBonusAmounts[emp.id] || "0") > 0)}
            rowKey={(emp) => emp.id}
          />
        </div>
      </div>

      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t">
        <div className="text-sm">
          <span className="text-muted-foreground">{t("payroll.total")} </span>
          <span className="font-semibold font-mono">
            {formatAmount(Object.values(bulkBonusAmounts).reduce((sum, amt) => sum + (parseFloat(amt) || 0), 0))}
          </span>
          <span className="text-muted-foreground ms-2">
            {t("payroll.employeeCount", {
              count: Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length,
            })}
          </span>
          {bulkBonusDate && <span className="text-muted-foreground ms-2">· {bulkBonusDate}</span>}
        </div>
        <BulkBonusReviewActions
          setBulkBonusStep={setBulkBonusStep}
          handlePrintBulkBonus={handlePrintBulkBonus}
          bulkBonusMutation={bulkBonusMutation}
        />
      </div>
    </div>
  );
}
