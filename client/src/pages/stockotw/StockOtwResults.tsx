import { EmptyState } from "@/components/ui/page-state";
import { Ship } from "lucide-react";
import { useCardLayout } from "@/hooks/use-card-layout";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog } from "@/i18n/catalog/stockotw";
import { StockOTWContentContent } from "./StockOTWContentContent";
import type { useStockOTWContentState } from "./useStockOTWContentState";

type ContentState = ReturnType<typeof useStockOTWContentState>;

export function StockOtwResults({ state }: { state: ContentState }) {
  const { t } = useModuleTranslation(stockotwCatalog);
  const cardLayout = useCardLayout();
  const { columnRules, filteredItems, hasLoadedSources, hasErrors, stockItems } = state;
  const empty = filteredItems.length === 0;
  return (
    <>
      {cardLayout || empty ? columnRules.cardControls : columnRules.filterNote}
      {hasLoadedSources &&
        (empty ? (
          !hasErrors && (
            <EmptyState
              icon={Ship}
              title={
                stockItems.length === 0
                  ? t("stockotw.noStockOnThe")
                  : columnRules.noMatches
                    ? t("stockotw.noItemsMatchThe")
                    : t("stockotw.noItemsMatchYour2")
              }
            />
          )
        ) : (
          <StockOTWContentContent {...state} cardLayout={cardLayout} />
        ))}
    </>
  );
}
