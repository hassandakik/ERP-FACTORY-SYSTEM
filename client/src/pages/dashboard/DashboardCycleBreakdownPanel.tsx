// Extracted from ./Dashboard.tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ImportCycleBalanceData } from "@/pages/dashboard/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";

export function DashboardCycleBreakdownPanel({
  setImportCycleExpanded,
  importCycleData,
  formatAmount,
}: {
  setImportCycleExpanded: Dispatch<SetStateAction<boolean>>;
  importCycleData: ImportCycleBalanceData;
  formatAmount: (amount: number | string | null | undefined) => string;
}) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <Card className="p-4 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-semibold">{t("dashboard.importCycleBreakdown")}</h3>
        <CloseButton setImportCycleExpanded={setImportCycleExpanded} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
        {[
          {
            label: "Supplier Balance",
            value: importCycleData.components.supplierBalance,
          },
          {
            label: "Stock on the Way",
            value: importCycleData.components.stockOtwValue,
          },
          {
            label: "Duty Agent",
            value: importCycleData.components.dutyAgentBalance,
          },
          {
            label: "Transporter Agent",
            value: importCycleData.components.transporterAgentBalance,
          },
          {
            label: "Loans",
            value: importCycleData.components.loansBalance,
          },
          { label: "Cash", value: importCycleData.components.cashBalance },
          { label: "Bank", value: importCycleData.components.bankBalance },
          {
            label: "Direct Expenses",
            value: importCycleData.components.directExpenseBalance,
          },
          {
            label: "Indirect Expenses",
            value: importCycleData.components.indirectExpenseBalance,
          },
          {
            label: "Income",
            value: importCycleData.components.incomeBalance,
          },
          {
            label: "Stock on Floor",
            value: importCycleData.components.stockOnFloorValue,
          },
          { label: "COGS", value: importCycleData.components.cogsBalance },
          {
            label: "Payroll Expense",
            value: importCycleData.components.payrollExpenseBalance,
          },
          {
            label: "Salary Advances",
            value: importCycleData.components.salaryAdvancesBalance,
          },
          {
            label: "Payroll Liabilities",
            value: importCycleData.components.payrollLiabilitiesBalance,
          },
        ].map(({ label, value }) => (
          <div key={label} className="flex justify-between py-1 border-b last:border-0">
            <span className="text-muted-foreground">{label}</span>
            <span
              className={cn(
                "font-mono font-medium",
                value === 0 ? "text-muted-foreground" : value > 0 ? "text-chart-2" : "text-destructive"
              )}
            >
              {formatAmount(value)}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-4 pt-3 border-t flex justify-between font-semibold">
        <span>{t("dashboard.netImbalance")}</span>
        <span className="font-mono text-destructive">{formatAmount(importCycleData.netImportCycleBalance)}</span>
      </div>
    </Card>
  );
}

function CloseButton({ setImportCycleExpanded }: { setImportCycleExpanded: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <Button
      aria-label={t("dashboard.close")}
      size="icon"
      variant="ghost"
      onClick={() => setImportCycleExpanded(false)}
      data-testid="button-close-cycle-breakdown"
    >
      <X className="h-4 w-4" />
    </Button>
  );
}
