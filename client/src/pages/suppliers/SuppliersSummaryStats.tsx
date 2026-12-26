// Extracted from ./useSuppliersState.tsx
import { StatCard } from "@/components/StatCard";
import { ArrowDownLeft, ArrowUpRight, Container, DollarSign, Users } from "lucide-react";
import type { SupplierWithStats } from "./supplierDisplay";
import type { supplierBalanceSides } from "./supplierDirectoryRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

export function SuppliersSummaryStats({
  isLoading,
  activeSuppliers,
  totalContainers,
  formatAmount,
  balanceSides,
}: {
  isLoading: boolean;
  activeSuppliers: SupplierWithStats[];
  totalContainers: number;
  formatAmount: (amount: number | string | null | undefined) => string;
  balanceSides: ReturnType<typeof supplierBalanceSides>;
}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.activeSuppliers")}
        value={activeSuppliers.length}
        icon={Users}
        data-testid="text-active-suppliers"
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.totalContainers")}
        value={totalContainers}
        icon={Container}
        tone="info"
        data-testid="text-total-containers"
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.weOwe")}
        value={formatAmount(balanceSides.weOwe)}
        icon={ArrowUpRight}
        tone="destructive"
        data-testid="text-we-owe"
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.owedToUs")}
        value={formatAmount(balanceSides.owedToUs)}
        icon={ArrowDownLeft}
        tone="success"
        data-testid="text-owed-to-us"
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.netOutstanding")}
        value={formatAmount(balanceSides.net)}
        icon={DollarSign}
        tone="warning"
        className="col-span-2 lg:col-span-1"
        data-testid="text-total-balance"
      />
    </div>
  );
}
