import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import type { ProductionRow } from "../factoryProductionTargetsModel";

export function ProductionProducedCount({ row }: { row: ProductionRow }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const produced = row.producedBales ?? 0;
  if (row.pendingBales === undefined) return <span>{produced}</span>;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="cursor-help font-semibold underline decoration-dotted underline-offset-4">
          {produced}
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <div className="space-y-1">
          <div>{t("factory-production.pendingFinCount", { count: row.pendingBales })}</div>
          <div>{t("factory-production.normalRefCount", { count: produced - row.pendingBales })}</div>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
