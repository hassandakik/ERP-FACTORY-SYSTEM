// Extracted from ./useSuppliersState.tsx
import { StatCard } from "@/components/StatCard";
import { ArrowDownLeft, ArrowUpRight, Container, DollarSign, Users } from "lucide-react";
import type { SupplierWithStats } from "./supplierDisplay";
import type { SupplierBalanceSide, supplierBalanceSides } from "./supplierDirectoryRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

// Amounts get the wider cards so a large figure stays on one line.
const COUNT_CARD = "sm:col-span-3 2xl:col-span-1";
const AMOUNT_CARD = "col-span-2 2xl:col-span-1";

interface BalanceCardsProps {
  isLoading: boolean;
  formatAmount: (amount: number | string | null | undefined) => string;
  balanceSides: ReturnType<typeof supplierBalanceSides>;
  /** The side the list is narrowed to; clicking its card again shows every supplier. */
  side: SupplierBalanceSide;
  onSideChange: (side: SupplierBalanceSide) => void;
}

function SupplierBalanceCards({ isLoading, formatAmount, balanceSides, side, onSideChange }: BalanceCardsProps) {
  const { t } = useModuleTranslation(suppliersCatalog);
  const sideCard = (card: SupplierBalanceSide) => ({
    selected: side === card,
    onClick: () => onSideChange(side === card ? "all" : card),
  });
  return (
    <>
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.weOwe")}
        value={formatAmount(balanceSides.weOwe)}
        icon={ArrowUpRight}
        tone="destructive"
        className={AMOUNT_CARD}
        data-testid="text-we-owe"
        {...sideCard("weOwe")}
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.owedToUs")}
        value={formatAmount(balanceSides.owedToUs)}
        icon={ArrowDownLeft}
        tone="success"
        className={AMOUNT_CARD}
        data-testid="text-owed-to-us"
        {...sideCard("owedToUs")}
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.netOutstanding")}
        value={formatAmount(balanceSides.net)}
        icon={DollarSign}
        tone="warning"
        className={AMOUNT_CARD}
        data-testid="text-total-balance"
      />
    </>
  );
}

export function SuppliersSummaryStats({
  isLoading,
  activeSuppliers,
  totalContainers,
  ...balances
}: BalanceCardsProps & { activeSuppliers: SupplierWithStats[]; totalContainers: number }) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 2xl:grid-cols-5">
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.activeSuppliers")}
        value={activeSuppliers.length}
        icon={Users}
        className={COUNT_CARD}
        data-testid="text-active-suppliers"
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("suppliers.totalContainers")}
        value={totalContainers}
        icon={Container}
        tone="info"
        className={COUNT_CARD}
        data-testid="text-total-containers"
      />
      <SupplierBalanceCards isLoading={isLoading} {...balances} />
    </div>
  );
}
