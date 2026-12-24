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
    <>
      {availableItems.map((item) => {
        const cartLine = cartById.get(item.variantId);
        const remaining = retailUnitsRemaining(
          { quantity: Math.min(item.quantity, cartLine?.quantity ?? item.quantity) },
          cartLine?.cartQuantity ?? 0
        );
        return (
          <div
            key={item.variantId}
            className="flex min-h-[68px] items-center gap-2 border-b px-3 py-2 hover:bg-muted/30"
          >
            <RetailPhotoGallery
              images={item.imageUrls ?? []}
              title={`${retailItemBrandCategory(item)} · ${item.color} / ${item.size}`}
              imageClassName="h-12 w-12 rounded-md border"
            />
            <button
              type="button"
              onClick={() => onPick(item)}
              disabled={remaining === 0}
              className="min-w-0 flex-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
              aria-label={t("pos.retailErpPosWorkspace.addSizeToSale", {
                name: String(item.name),
                color: String(item.color),
                size: String(item.size),
              })}
            >
              <div className="truncate text-sm font-semibold" data-no-translate>
                {retailItemBrandCategory(item)}
              </div>
              <div className="truncate text-xs text-muted-foreground" data-no-translate>
                {item.color} / {item.size}
              </div>
              <div className="truncate font-mono text-[11px] text-muted-foreground" data-no-translate>
                {item.barcode}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold" data-no-translate>
                  {item.promotion ? money(item.promotion.promotionPrice) : money(item.price)}
                </span>
                <span className={remaining > 0 ? "text-success-soft-foreground" : "text-muted-foreground"}>
                  {remaining > 0 ? `Available ${remaining}` : "All in cart"}
                </span>
              </div>
            </button>
          </div>
        );
      })}
    </>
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
  if (hasLocation && onRetry) return <ErrorState onAction={onRetry} actionLabel="Try again" />;
  if (message) return <div className="p-5 text-sm text-muted-foreground">{message}</div>;
  return <RetailPosItemRows items={items} cart={cart} onPick={onPick} />;
}
