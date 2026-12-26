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
            label: t("dashboard.supplierBalance"),
            value: importCycleData.components.supplierBalance,
          },
          {
            label: t("dashboard.stockOnTheWay"),
            value: importCycleData.components.stockOtwValue,
          },
          {
            label: t("dashboard.dutyAgent"),
            value: importCycleData.components.dutyAgentBalance,
          },
          {
            label: t("dashboard.transporterAgent"),
            value: importCycleData.components.transporterAgentBalance,
          },
          {
            label: t("dashboard.loans"),
            value: importCycleData.components.loansBalance,
          },
          { label: t("dashboard.cash"), value: importCycleData.components.cashBalance },
          { label: t("dashboard.bank"), value: importCycleData.components.bankBalance },
          {
            label: t("dashboard.directExpenses"),
            value: importCycleData.components.directExpenseBalance,
          },
          {
            label: t("dashboard.indirectExpenses"),
            value: importCycleData.components.indirectExpenseBalance,
          },
          {
            label: t("dashboard.income"),
            value: importCycleData.components.incomeBalance,
          },
          {
            label: t("dashboard.stockOnFloor"),
            value: importCycleData.components.stockOnFloorValue,
          },
          { label: "COGS", value: importCycleData.components.cogsBalance },
          {
            label: t("dashboard.payrollExpense"),
            value: importCycleData.components.payrollExpenseBalance,
          },
          {
            label: t("dashboard.salaryAdvances"),
            value: importCycleData.components.salaryAdvancesBalance,
          },
          {
            label: t("dashboard.payrollLiabilities"),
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
