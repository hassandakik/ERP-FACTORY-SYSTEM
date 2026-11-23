// Extracted from ./EditProformaV5Drawer.tsx
import { Button } from "@/components/ui/button";
import { CheckCircle2, BookmarkCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { useEditProformaV5DrawerModel } from "./EditProformaV5DrawerModel";

export function EditProformaV5DrawerSection1({ m }: { m: ReturnType<typeof useEditProformaV5DrawerModel> }) {
  return (
    <div className="mx-3 flex flex-wrap items-center gap-2 border-x border-b bg-card/70 px-3.5 py-3 sm:mx-5 sm:px-4">
      {m.zeroItemCount > 0 && (
        <div className="">
          <Button
            size="default"
            variant={m.showZeroItems ? "secondary" : "outline"}
            onClick={() => m.setShowZeroItems((v) => !v)}
            data-testid="button-edit-v5-toggle-zero"
            className="h-9 rounded-full px-4 text-xs font-semibold"
          >
            {m.showZeroItems ? `Hide 0-stock (${m.zeroItemCount})` : `Show 0-stock (${m.zeroItemCount})`}
          </Button>
        </div>
      )}

      {m.nonPositiveCount > 0 && (
        <div className="">
          <Button
            size="default"
            variant={m.hideNonPositive ? "default" : "outline"}
            onClick={() => m.setHideNonPositive((v) => !v)}
            data-testid="button-edit-v5-hide-non-positive"
            className="h-9 rounded-full px-4 text-xs font-semibold"
          >
            {m.hideNonPositive
              ? `Show all (${m.nonPositiveCount} hidden)`
              : `Hide 0 & negative (${m.nonPositiveCount})`}
          </Button>
        </div>
      )}

      {m.garbageWipersCount > 0 && (
        <div>
          <Button
            size="default"
            variant={m.showGarbageWipers ? "secondary" : "outline"}
            onClick={() => m.setShowGarbageWipers((v) => !v)}
            data-testid="button-edit-v5-toggle-garbage-wipers"
            className="h-9 rounded-full px-4 text-xs font-semibold"
          >
            {m.showGarbageWipers
              ? `Hide Garbage/Wipers (${m.garbageWipersCount})`
              : `Show Garbage/Wipers (${m.garbageWipersCount})`}
          </Button>
        </div>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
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
          {m.appliedPrice === "sell" && <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-primary" />}
          Apply Sell Price
        </Button>
        <Button
          size="sm"
          variant={m.appliedPrice === "prod" ? "secondary" : "outline"}
          onClick={m.applyCatalogProductionPrice}
          disabled={!m.productsQuery.data}
          data-testid="button-edit-v5-apply-prod-price"
          className={cn(
            "h-9 rounded-full px-4 text-xs font-semibold",
            m.appliedPrice === "prod" && "ring-2 ring-violet-500/40"
          )}
        >
          {m.appliedPrice === "prod" && <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-primary" />}
          Apply Prod Price
        </Button>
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
              ? "Could not load saved agreed prices for this customer"
              : m.customerPriceListQuery.data?.length
                ? `Apply ${m.customerPriceListQuery.data.length} saved agreed price(s) for this customer`
                : "No agreed prices saved for this customer yet"
          }
          className={cn(
            "h-9 rounded-full px-4 text-xs font-semibold",
            m.appliedPrice === "customer" && "ring-2 ring-violet-500/40"
          )}
        >
          {m.appliedPrice === "customer" && <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-primary" />}
          <BookmarkCheck className="h-3.5 w-3.5 mr-1.5" />
          Apply Saved Agreed Prices
          {m.customerPriceListQuery.data && m.customerPriceListQuery.data.length > 0 && (
            <span className="ml-1 text-[11px] opacity-70">({m.customerPriceListQuery.data.length})</span>
          )}
        </Button>
      </div>
    </div>
  );
}
