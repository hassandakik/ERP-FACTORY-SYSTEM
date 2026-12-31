import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { ArrowDownCircle, ArrowUpCircle, Package } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { formatQuantity } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

interface KpiCardsProps {
  totalReceived: number;
  totalReceivedValue: number;
  totalUsed: number;
  totalUsedValue: number;
  totalFree: number;
  totalValue: number;
}

/**
 * Presentation-only KPI cards. Values and their authoritative calculation
 * continue to come from ProductionRawStock; no costing logic lives here.
 */
export function KpiCards({
  totalReceived,
  totalReceivedValue,
  totalUsed,
  totalUsedValue,
  totalFree,
  totalValue,
}: KpiCardsProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const displayAmount = useDisplayUsdFormatter();
  const kg = (weight: number, testId: string) => (
    <span data-testid={testId}>
      {formatQuantity(weight)}{" "}
      <span className="text-xs font-semibold text-muted-foreground">{t("factory-raw.kg2")}</span>
    </span>
  );
  const money = (amount: number, testId: string) => <span data-testid={testId}>{displayAmount(amount)}</span>;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3" data-testid="raw-production-kpis">
      <StatCard
        filled
        title={t("factory-raw.freeAvailable")}
        value={kg(totalFree, "text-total-free")}
        hint={
          <span data-testid="text-total-value">
            {tNode("factory-raw.stockValue", {
              displayAmount: <span className="font-semibold text-foreground">{displayAmount(totalValue)}</span>,
            })}
          </span>
        }
        icon={Package}
        tone="success"
      />
      <StatCard
        filled
        title={t("factory-raw.totalReceived")}
        value={kg(totalReceived, "text-total-received")}
        hint={money(totalReceivedValue, "text-total-received-value")}
        icon={ArrowDownCircle}
        tone="primary"
      />
      <StatCard
        filled
        title={t("factory-raw.totalUsed")}
        value={kg(totalUsed, "text-total-used")}
        hint={money(totalUsedValue, "text-total-used-value")}
        icon={ArrowUpCircle}
        tone="warning"
      />
    </div>
  );
}
