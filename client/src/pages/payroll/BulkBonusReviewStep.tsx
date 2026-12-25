// Extracted from ./BulkBonusDialog.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import type { BulkBonusController } from "./useBulkBonus";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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
          <Table mobileLayout="cards">
            <EmployeeLabelTableHeader />
            <TableBody>
              {employeeStaff
                .filter((emp) => parseFloat(bulkBonusAmounts[emp.id] || "0") > 0)
                .map((emp) => {
                  const pending = pendingBonuses[emp.id];
                  return (
                    <TableRow key={emp.id}>
                      <TableCell className="font-medium">
                        {emp.firstName} {emp.lastName}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">
                        {pending?.description || bulkBonusNotes || t("payroll.bonus")}
                      </TableCell>
                      <TableCell className="text-end font-mono font-semibold">
                        {formatAmount(parseFloat(bulkBonusAmounts[emp.id] || "0"))}
                      </TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t">
        <div className="text-sm">
          <span className="text-muted-foreground">{t("payroll.total")} </span>
          <span className="font-semibold font-mono">
            {formatAmount(Object.values(bulkBonusAmounts).reduce((sum, amt) => sum + (parseFloat(amt) || 0), 0))}
          </span>
          <span className="text-muted-foreground ms-2">
            ({Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length} {t("payroll.employees")}
          </span>
          {bulkBonusDate && <span className="text-muted-foreground ms-2">· {bulkBonusDate}</span>}
        </div>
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
      </div>
    </div>
  );
}

function EmployeeLabelTableHeader() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <TableHeader className="sticky top-0 bg-background">
      <TableRow>
        <TableHead>{t("payroll.employeeLabel")}</TableHead>
        <TableHead>{t("payroll.description")}</TableHead>
        <TableHead className="text-end">{t("payroll.amount")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
