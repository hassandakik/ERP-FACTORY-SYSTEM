import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { visibleAllocationProformas } from "../openAllocationDetails";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { V5MobileArticleCard } from "./V5MobileArticleCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryStockAllocationV5Model>;

/**
 * Phone layout for the V5 allocation rows.
 *
 * Mounted instead of the desktop table on phone layouts (`useCardLayout`). Cards
 * mount in nearby chunks so long allocations scroll without building every card.
 */
export function FactoryStockAllocationV5MobileList({ model }: { model: Model }) {
  const [, navigate] = useLocation();
  // View Only / Create Only roles see allocations without proforma or container actions.
  const recordChanges = useExistingRecordChangeAccess();
  const actions = { model, canChange: recordChanges.allowed, navigate };

  return (
    <div className="space-y-3 overflow-y-auto p-3 md:hidden phone-land:block" data-testid="v5-mobile-list">
      {model.totals && <V5MobileTotals totals={model.totals} />}

      <DirectoryChunks
        count={model.rows.length}
        chunkClassName="space-y-3"
        render={(start, end) =>
          model.rows
            .slice(start, end)
            .map((row) => (
              <V5MobileArticleCard
                key={`mobile-${row.articleCode}`}
                row={row}
                visibleProformas={visibleAllocationProformas(row.proformaDetails, model.focusProformaId)}
                actions={actions}
              />
            ))
        }
      />
    </div>
  );
}

function V5MobileTotals({ totals }: { totals: NonNullable<Model["totals"]> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/30 p-3" data-testid="v5-mobile-totals">
      <div>
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-sales.stock")}</div>
        <div className="font-mono text-sm font-bold text-success-soft-foreground">{totals.stockAvailable}</div>
      </div>
      <div>
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-sales.expected")}</div>
        <div className="font-mono text-sm font-bold text-warning-soft-foreground">{totals.expectedToLoad}</div>
      </div>
      <div>
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-sales.loaded")}</div>
        <div className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400">{totals.totalLoaded}</div>
      </div>
      <div>
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-sales.balance")}</div>
        <div className={cn("font-mono text-sm font-bold", totals.freeToPromise < 0 && "text-destructive")}>
          {totals.freeToPromise > 0 ? `+${totals.freeToPromise}` : totals.freeToPromise}
        </div>
      </div>
    </div>
  );
}
