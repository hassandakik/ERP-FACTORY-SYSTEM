import type { ReportData } from "../types";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StatRow } from "./StatRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** Cumulative Rate and Value of the balance on the table. */
export function BalanceOnTableCostRows({ balance }: { balance?: ReportData["balanceOnTable"] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  return (
    <>
      <StatRow label={t("factory-production.cumulativeRate")} value={fmtMoney(balance?.costPerKg ?? 0, 3, 4)} />
      <StatRow label={t("factory-production.value")} value={fmtMoney(balance?.value ?? 0)} />
    </>
  );
}
