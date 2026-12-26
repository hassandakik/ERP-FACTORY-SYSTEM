// Extracted from ./EditProformaV5Drawer.tsx
import { Button } from "@/components/ui/button";
import { CheckCircle2, BookmarkCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { useEditProformaV5DrawerModel } from "./EditProformaV5DrawerModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

export function EditProformaV5StockToolbar({ m }: { m: ReturnType<typeof useEditProformaV5DrawerModel> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const renderCheckCircle2 = () => (
    <Button
      size="sm"
      variant={m.appliedPrice === "sell" ? "secondary" : "outline"}
      onClick={m.applyCatalogSellingPrice}
      disabled={!m.productsQuery.data}
      data-testid="button-edit-v5-apply-sell-price"
      className={cn(
        "h-9 rounded-full px-4 text-xs font-semibold",
        m.appliedPrice === "sell" && "ring-2 ring-violet-500/40"
      )}
    >
      {m.appliedPrice === "sell" && <CheckCircle2 className="h-3.5 w-3.5 me-1.5 text-primary" />}
      {t("factory-sales.applySellPrice")}
    </Button>
  );
  const renderButton = () => (
    <Button
      size="default"
      variant={m.showZeroItems ? "secondary" : "outline"}
      onClick={() => m.setShowZeroItems((v) => !v)}
      data-testid="button-edit-v5-toggle-zero"
      className="h-9 rounded-full px-4 text-xs font-semibold"
    >
      {m.showZeroItems
        ? t("factory-sales.hide0Stock", { zeroItemCount: String(m.zeroItemCount) })
        : t("factory-sales.show0Stock", { zeroItemCount: String(m.zeroItemCount) })}
    </Button>
  );
  return (
    <div className="mx-3 flex flex-wrap items-center gap-2 border-x border-b bg-card/70 px-3.5 py-3 sm:mx-5 sm:px-4">
      {m.zeroItemCount > 0 && <div className="">{renderButton()}</div>}
      {renderNonPositiveWarning(m)}

      {m.garbageWipersCount > 0 && (
        <div>
          <HideGarbageWipersButton m={m} />
        </div>
      )}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        {renderCheckCircle2()}

        <Button
          size="sm"
          variant={m.appliedPrice === "customer" ? "secondary" : "outline"}
          onClick={m.applySavedAgreedPrices}
          disabled={
            !m.initialized ||
            m.customerPriceListQuery.isFetching ||
            m.customerPriceListQuery.isError ||
            !m.customerPriceListQuery.data?.length
          }
          data-testid="button-edit-v5-apply-customer-price"
          title={
            m.customerPriceListQuery.isError
              ? t("factory-sales.couldNotLoadSaved")
              : m.customerPriceListQuery.data?.length
                ? t("factory-sales.applySavedAgreedPrice2", { count: String(m.customerPriceListQuery.data.length) })
                : t("factory-sales.noAgreedPricesSaved2")
          }
          className={cn(
            "h-9 rounded-full px-4 text-xs font-semibold",
            m.appliedPrice === "customer" && "ring-2 ring-violet-500/40"
          )}
        >
          {m.appliedPrice === "customer" && <CheckCircle2 className="h-3.5 w-3.5 me-1.5 text-primary" />}
          <BookmarkCheck className="h-3.5 w-3.5 me-1.5" />
          {t("factory-sales.applySavedAgreedPrices2")}
          {m.customerPriceListQuery.data && m.customerPriceListQuery.data.length > 0 && (
            <span className="ms-1 text-[11px] opacity-70">({m.customerPriceListQuery.data.length})</span>
          )}
        </Button>
      </div>
    </div>
  );
}

function HideGarbageWipersButton({ m }: { m: ReturnType<typeof useEditProformaV5DrawerModel> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      size="default"
      variant={m.showGarbageWipers ? "secondary" : "outline"}
      onClick={() => m.setShowGarbageWipers((v) => !v)}
      data-testid="button-edit-v5-toggle-garbage-wipers"
      className="h-9 rounded-full px-4 text-xs font-semibold"
    >
      {m.showGarbageWipers
        ? t("factory-sales.hideGarbageWipers", { garbageWipersCount: String(m.garbageWipersCount) })
        : t("factory-sales.showGarbageWipers", { garbageWipersCount: String(m.garbageWipersCount) })}
    </Button>
  );
}

function renderNonPositiveWarning(m: {
  nonPositiveCount: number;
  hideNonPositive: boolean;
  setHideNonPositive: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    m.nonPositiveCount > 0 && (
      <div className="">
        <Button
          size="default"
          variant={m.hideNonPositive ? "default" : "outline"}
          onClick={() => m.setHideNonPositive((v) => !v)}
          data-testid="button-edit-v5-hide-non-positive"
          className="h-9 rounded-full px-4 text-xs font-semibold"
        >
          {m.hideNonPositive ? (
            <FactorySalesMessage
              k="factory-sales.showAllHidden"
              params={{ nonPositiveCount: String(m.nonPositiveCount) }}
            />
          ) : (
            <FactorySalesMessage
              k="factory-sales.hide0Negative"
              params={{ nonPositiveCount: String(m.nonPositiveCount) }}
            />
          )}
        </Button>
      </div>
    )
  );
}
