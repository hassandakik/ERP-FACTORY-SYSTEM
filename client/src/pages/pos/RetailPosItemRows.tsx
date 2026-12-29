import { Plus } from "lucide-react";
// Extracted from ./RetailErpPosWorkspace.tsx
import { memo, useMemo } from "react";
import { ErrorState } from "@/components/ui/page-state";
import { RetailPhotoGallery } from "@/pages/retail/RetailProductImage";
import { money, retailItemBrandCategory, type CartLine, type RetailPosItem } from "./retailPosTypes";
import { retailUnitsRemaining } from "./useRetailCartState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

const RetailPosItemRows = memo(function RetailPosItemRows({
  items,
  cart,
  onPick,
}: {
  items: RetailPosItem[];
  cart: CartLine[];
  onPick: (item: RetailPosItem) => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const availableItems = useMemo(() => items.filter((item) => item.quantity > 0), [items]);
  const cartById = useMemo(() => new Map(cart.map((line) => [line.variantId, line])), [cart]);
  return (
    <div className="retail-products-grid grid gap-3 p-3 pt-1">
      {availableItems.map((item) => {
        const cartLine = cartById.get(item.variantId);
        const remaining = retailUnitsRemaining(
          { quantity: Math.min(item.quantity, cartLine?.quantity ?? item.quantity) },
          cartLine?.cartQuantity ?? 0
        );
        return (
          <div
            key={item.variantId}
            className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/60"
          >
            <RetailPhotoGallery
              images={item.imageUrls ?? []}
              title={`${retailItemBrandCategory(item)} · ${item.color} / ${item.size}`}
              className="w-full rounded-none"
              imageClassName="aspect-[1.28] w-full object-contain bg-muted"
            />
            <button
              type="button"
              onClick={() => onPick(item)}
              disabled={remaining === 0}
              className="min-w-0 flex-1 p-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
              aria-label={t("pos.retailErpPosWorkspace.addSizeToSale", {
                name: item.name,
                color: item.color,
                size: item.size,
              })}
            >
              <div className="truncate text-sm font-semibold" data-no-translate>
                {retailItemBrandCategory(item)}
              </div>
              <div className="truncate text-xs text-muted-foreground" data-no-translate>
                {item.color} / {item.size}
              </div>
              <div className="sr-only" data-no-translate>
                {item.barcode}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-lg">
                <span className="font-semibold" data-no-translate>
                  {item.promotion ? money(item.promotion.promotionPrice) : money(item.price)}
                </span>
                <span className="absolute start-2 top-2 rounded-md bg-background/95 px-2 py-1 text-[11px] font-medium text-foreground">
                  {remaining > 0 ? t("pos.available", { remaining }) : t("pos.allInCart")}
                </span>
                <Plus className="size-7 rounded-lg bg-primary p-1 text-primary-foreground" aria-hidden="true" />{" "}
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
});

/** What the item picker lists: a prompt, a load failure, or the variants that can be sold here. */
export function RetailPickerResults({
  items,
  cart,
  onPick,
  loading,
  hasLocation,
  onRetry,
}: {
  items: RetailPosItem[];
  cart: CartLine[];
  onPick: (item: RetailPosItem) => void;
  loading: boolean;
  hasLocation: boolean;
  onRetry?: () => void;
}) {
  const { t } = useModuleTranslation(posCatalog);
  const message = !hasLocation
    ? t("pos.retailErpPosWorkspace.selectASellingLocationToLoad")
    : loading
      ? t("pos.retailErpPosWorkspace.loadingVariants")
      : items.some((item) => item.quantity > 0)
        ? null
        : t("pos.retailErpPosWorkspace.noMatchingRetailVariants");
  if (hasLocation && onRetry) return <ErrorState onAction={onRetry} actionLabel={t("pos.tryAgain")} />;
  if (message) return <div className="p-5 text-sm text-muted-foreground">{message}</div>;
  return <RetailPosItemRows items={items} cart={cart} onPick={onPick} />;
}
