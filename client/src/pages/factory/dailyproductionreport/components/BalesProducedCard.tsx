// Extracted from ./ProductionTabPanelSection.tsx
import { formatKg } from "@/lib/format";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { ProductionFigure } from "./ProductionFigure";
import { StatRow } from "./StatRow";
import { useProductionTabPanelState } from "./useProductionTabPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export type ProductionPanelProps = Pick<
  ReturnType<typeof useProductionTabPanelState>,
  "costsHidden" | "data" | "isLoading" | "isOwner" | "valuationMode"
>;

export function BalesProducedCard({ costsHidden, data, isLoading, isOwner, valuationMode }: ProductionPanelProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <ProductionFigure
      title={t("factory-production.balesProduced")}
      value={data?.production.totalBales ?? 0}
      isLoading={isLoading}
      testId="card-bales-produced"
    >
      <StatRow label={t("factory-production.weight")} value={formatKg(data?.production.totalWeightKg ?? 0)} />
      {!costsHidden && !isOwner && <ProducedValueRows data={data} valuationMode={valuationMode} />}
    </ProductionFigure>
  );
}

/** What the bales are worth, in total and per kilo. */
function ProducedValueRows({ data, valuationMode }: Pick<ProductionPanelProps, "data" | "valuationMode">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  const selling = valuationMode === "selling";
  // Match the "Productions" KG shown in the weight breakdown (bales + wipers/garbage).
  // Only the displayed per-KG rate changes; the value and weight totals stay untouched.
  const kg = (data?.production.totalWeightKg ?? 0) + (data?.wipersGarbage.totalWeightKg ?? 0);
  const value = data?.production.totalValue ?? 0;
  return (
    <>
      <StatRow
        label={selling ? t("factory-production.sellingValue") : t("factory-production.costValue")}
        value={fmtMoney(value)}
      />
      <StatRow
        label={selling ? t("factory-production.sellingKg") : t("factory-production.costKg")}
        value={fmtMoney(kg > 0 ? value / kg : 0, 3, 4)}
      />
    </>
  );
}
