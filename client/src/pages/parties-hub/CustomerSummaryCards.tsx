/** The four figures above the Customers list. */
import { ArrowDownLeft, ArrowUpRight, Users, Wallet } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { partiesHubCatalog } from "@/i18n/catalog/parties-hub";

export function CustomerSummaryCards({
  isLoading,
  formatAmount,
  totalReceivable,
  totalPayable,
  totalCustomers,
  withBalance,
}: {
  isLoading: boolean;
  formatAmount: (amount: number) => string;
  totalReceivable: number;
  totalPayable: number;
  totalCustomers: number;
  withBalance: number;
}) {
  const { t } = useModuleTranslation(partiesHubCatalog);
  const card = { filled: true, compact: true, loading: isLoading };
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        {...card}
        title={t("parties-hub.receivable")}
        value={formatAmount(totalReceivable)}
        icon={ArrowDownLeft}
        tone="success"
      />
      <StatCard
        {...card}
        title={t("parties-hub.payable")}
        value={formatAmount(totalPayable)}
        icon={ArrowUpRight}
        tone="destructive"
      />
      <StatCard {...card} title={t("parties-hub.totalCustomers")} value={totalCustomers} icon={Users} tone="primary" />
      <StatCard {...card} title={t("parties-hub.withBalance")} value={withBalance} icon={Wallet} tone="info" />
    </div>
  );
}
