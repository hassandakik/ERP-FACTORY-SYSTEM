/** The totals under the bonus sheet. */
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { dollars, type useProductionBonusWeeklySheetState } from "./ProductionBonusWeeklySheetLinkedDailyProgress";

type SheetState = ReturnType<typeof useProductionBonusWeeklySheetState>;

export function SheetTotal({
  totalProduced,
  totalTarget,
  totalExtra,
  t,
}: Pick<SheetState, "totalProduced" | "totalTarget" | "totalExtra" | "t">) {
  return (
    <>
      <strong className="block text-lg">{totalProduced}</strong>
      <span className="text-[11px] font-normal text-muted-foreground">
        {t("target")}: {totalTarget} · +{totalExtra} {t("extra")}
      </span>
    </>
  );
}

export function BonusTotal({ displayedTotal, includesWeekly }: Pick<SheetState, "displayedTotal" | "includesWeekly">) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      {dollars(displayedTotal)}
      {includesWeekly && (
        <span className="block text-[11px] font-normal text-muted-foreground">
          {mt("factory-production.includesWeeklyEstimatesUse")}
        </span>
      )}
    </>
  );
}
