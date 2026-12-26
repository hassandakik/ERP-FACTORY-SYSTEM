import type { Dispatch, SetStateAction } from "react";
// Extracted from ./CreateProformaV5DetailsForm.tsx
import type React from "react";
import { Button } from "@/components/ui/button";
import { BookmarkCheck, CheckCircle, CheckCircle2, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCreateProformaV5DrawerState } from "./useCreateProformaV5DrawerState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

export function CreateProformaV5StockToolbar({
  appliedPrice,
  applyCatalogSellingPrice,
  articleRows,
  customerId,
  customerPriceListQuery,
  destination,
  draftStatus,
  garbageWipersCount,
  hideNonPositive,
  negativeCount,
  nonPositiveCount,
  productsQuery,
  setAppliedPrice,
  setHideNonPositive,
  setSellingPrices,
  setShowGarbageWipers,
  setShowNegativeOnly,
  showGarbageWipers,
  showZeroItems,
  setShowZeroItems,
  zeroItemCount,
  showNegativeOnly,
}: Pick<
  Pick<
    ReturnType<typeof useCreateProformaV5DrawerState>,
    | "appliedPrice"
    | "applyCatalogProductionPrice"
    | "applyCatalogSellingPrice"
    | "articleRows"
    | "containerCount"
    | "customerId"
    | "customerPriceListQuery"
    | "customersQuery"
    | "destination"
    | "draftStatus"
    | "errors"
    | "garbageWipersCount"
    | "hideNonPositive"
    | "isActive"
    | "negativeCount"
    | "nonPositiveCount"
    | "productsQuery"
    | "proformaName"
    | "sendToLoading"
    | "setAppliedPrice"
    | "setContainerCount"
    | "setCustomerId"
    | "setDestination"
    | "setErrors"
    | "setHideNonPositive"
    | "setIsActive"
    | "setProformaName"
    | "setSellingPrices"
    | "setSendToLoading"
    | "setShowGarbageWipers"
    | "setShowNegativeOnly"
    | "showGarbageWipers"
    | "showZeroItems"
    | "setShowZeroItems"
    | "zeroItemCount"
    | "showNegativeOnly"
  >,
  | "appliedPrice"
  | "applyCatalogProductionPrice"
  | "applyCatalogSellingPrice"
  | "articleRows"
  | "customerId"
  | "customerPriceListQuery"
  | "destination"
  | "draftStatus"
  | "garbageWipersCount"
  | "hideNonPositive"
  | "negativeCount"
  | "nonPositiveCount"
  | "productsQuery"
  | "setAppliedPrice"
  | "setHideNonPositive"
  | "setSellingPrices"
  | "setShowGarbageWipers"
  | "setShowNegativeOnly"
  | "showGarbageWipers"
  | "showZeroItems"
  | "setShowZeroItems"
  | "zeroItemCount"
  | "showNegativeOnly"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const renderBookmarkCheck = () => (
    <Button
      size="sm"
      variant={(appliedPrice as string) === "customer" ? "secondary" : "outline"}
      onClick={() => {
        if (!customerPriceListQuery.data?.length) {
          return;
        }
        const priceMap = new Map(customerPriceListQuery.data.map((r) => [r.article_code, r.price_per_bale]));
        setSellingPrices((prev) => {
          const next = { ...prev };
          for (const row of articleRows) {
            const agreed = priceMap.get(row.articleCode);
            if (agreed && parseFloat(agreed) > 0) next[row.articleCode] = agreed;
          }
          return next;
        });
        setAppliedPrice("customer" as React.SetStateAction<"sell" | "prod" | null>);
      }}
      disabled={!destination.trim() || !customerPriceListQuery.data?.length}
      data-testid="button-v5-apply-customer-price"
      title={
        customerPriceListQuery.data?.length
          ? t("factory-sales.applyAgreedPriceS", {
              count: String(customerPriceListQuery.data.length),
              destination: String(destination),
            })
          : t("factory-sales.noAgreedPricesSaved")
      }
      className={cn(
        "h-9 rounded-full px-4 text-xs font-semibold",
        (appliedPrice as string) === "customer" && "ring-2 ring-violet-500/40"
      )}
    >
      {(appliedPrice as string) === "customer" && <CheckCircle2 className="h-3.5 w-3.5 me-1.5 text-primary" />}
      <BookmarkCheck className="h-3.5 w-3.5 me-1.5" />
      {t("factory-sales.agreedPrices")}
      {customerPriceListQuery.data && customerPriceListQuery.data.length > 0 && (
        <span className="ms-1 text-[11px] opacity-70">({customerPriceListQuery.data.length})</span>
      )}
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
      <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground shrink-0" />

      {renderZeroItemsButton(zeroItemCount, showZeroItems, setShowZeroItems)}

      {nonPositiveCount > 0 && (
        <ShowAllBalancesHiddenButton
          hideNonPositive={hideNonPositive}
          setHideNonPositive={setHideNonPositive}
          setShowNegativeOnly={setShowNegativeOnly}
          nonPositiveCount={nonPositiveCount}
        />
      )}

      {negativeCount > 0 && (
        <Button
          size="sm"
          variant={showNegativeOnly ? "destructive" : "outline"}
          onClick={() => {
            setShowNegativeOnly((v) => !v);
            setHideNonPositive(false);
          }}
          data-testid="button-v5-show-negative-only"
          className="h-9 rounded-full px-4 text-xs font-semibold"
        >
          {showNegativeOnly
            ? t("factory-sales.negativeOnly", { negativeCount: String(negativeCount) })
            : t("factory-sales.negativeOnly", { negativeCount: String(negativeCount) })}
        </Button>
      )}

      {renderWipersButton(garbageWipersCount, showGarbageWipers, setShowGarbageWipers)}

      <div className="w-px h-4 bg-border mx-0.5" />

      <Button
        size="sm"
        variant={appliedPrice === "sell" ? "secondary" : "outline"}
        onClick={() => {
          applyCatalogSellingPrice();
          setAppliedPrice("sell");
        }}
        disabled={!productsQuery.data}
        data-testid="button-v5-apply-sell-price"
        className={cn(
          "h-9 rounded-full px-4 text-xs font-semibold",
          appliedPrice === "sell" && "ring-2 ring-violet-500/40"
        )}
      >
        {appliedPrice === "sell" && <CheckCircle2 className="h-3.5 w-3.5 me-1.5 text-primary" />}
        {t("factory-sales.sellPrice")}
      </Button>
      {customerId && renderBookmarkCheck()}

      {draftStatus === "saved" && renderCreateProformaV5StockToolbarSpan()}
    </div>
  );
}

function renderCreateProformaV5StockToolbarSpan() {
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground ms-1">
      <CheckCircle className="h-3 w-3 text-success-soft-foreground" />
      <FactorySalesMessage k="factory-sales.draftAutosaved" />
    </span>
  );
}

function renderZeroItemsButton(
  zeroItemCount: number,
  showZeroItems: boolean,
  setShowZeroItems: React.Dispatch<React.SetStateAction<boolean>>
) {
  return (
    zeroItemCount > 0 && (
      <Button
        size="sm"
        variant={showZeroItems ? "secondary" : "outline"}
        onClick={() => setShowZeroItems((value) => !value)}
        aria-pressed={showZeroItems}
        data-testid="button-v5-toggle-zero"
        className="h-9 rounded-full px-4 text-xs font-semibold"
      >
        {showZeroItems ? (
          <FactorySalesMessage k="factory-sales.hide0Stock" params={{ zeroItemCount: String(zeroItemCount) }} />
        ) : (
          <FactorySalesMessage k="factory-sales.show0Stock" params={{ zeroItemCount: String(zeroItemCount) }} />
        )}
      </Button>
    )
  );
}

function renderWipersButton(
  garbageWipersCount: number,
  showGarbageWipers: boolean,
  setShowGarbageWipers: React.Dispatch<React.SetStateAction<boolean>>
) {
  return (
    garbageWipersCount > 0 && (
      <Button
        size="sm"
        variant={showGarbageWipers ? "secondary" : "outline"}
        onClick={() => setShowGarbageWipers((v) => !v)}
        data-testid="button-v5-toggle-garbage-wipers"
        className="h-9 rounded-full px-4 text-xs font-semibold"
      >
        {showGarbageWipers ? (
          <FactorySalesMessage
            k="factory-sales.hideGarbageWipers"
            params={{ garbageWipersCount: String(garbageWipersCount) }}
          />
        ) : (
          <FactorySalesMessage
            k="factory-sales.showGarbageWipers"
            params={{ garbageWipersCount: String(garbageWipersCount) }}
          />
        )}
      </Button>
    )
  );
}

function ShowAllBalancesHiddenButton({
  hideNonPositive,
  setHideNonPositive,
  setShowNegativeOnly,
  nonPositiveCount,
}: {
  hideNonPositive: boolean;
  setHideNonPositive: Dispatch<SetStateAction<boolean>>;
  setShowNegativeOnly: Dispatch<SetStateAction<boolean>>;
  nonPositiveCount: number;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      size="sm"
      variant={hideNonPositive ? "default" : "outline"}
      onClick={() => {
        setHideNonPositive((v) => !v);
        setShowNegativeOnly(false);
      }}
      data-testid="button-v5-hide-non-positive"
      className="h-9 rounded-full px-4 text-xs font-semibold"
    >
      {hideNonPositive
        ? t("factory-sales.showAllBalancesHidden", { nonPositiveCount: String(nonPositiveCount) })
        : t("factory-sales.positiveBalanceOnlyHidden", { nonPositiveCount: String(nonPositiveCount) })}
    </Button>
  );
}
