// Extracted from ./WorkersTab.tsx
import { StatCard } from "@/components/StatCard";
import { Banknote, CheckCheck, Users, WalletCards } from "lucide-react";
import type { Employee } from "@shared/schema";
import type { WorkerGroup } from "./payrollTypes";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

interface WorkersTabStatsProps {
  workersOnly: Employee[];
  activeWorkers: number;
  workerGroupsOnly: WorkerGroup[];
  selectedPayments: Employee[];
  totalAmount: number;
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
}

export function WorkersTabStats({
  workersOnly,
  activeWorkers,
  workerGroupsOnly,
  selectedPayments,
  totalAmount,
  formatAmount,
}: WorkersTabStatsProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatCard filled icon={Users} title={t("payroll.totalWorkers")} value={workersOnly.length} />
      <StatCard filled tone="success" icon={CheckCheck} title={t("payroll.activeWorkers")} value={activeWorkers} />
      <StatCard
        filled
        tone="chart-4"
        icon={WalletCards}
        title={t("payroll.workerGroups")}
        value={workerGroupsOnly.length}
      />
      <StatCard
        filled
        tone="warning"
        icon={Banknote}
        title={t("payroll.selectedToPay")}
        value={selectedPayments.length}
        hint={formatAmount(totalAmount)}
      />
    </div>
  );
}
