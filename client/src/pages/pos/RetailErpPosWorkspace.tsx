import { memo, useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import { Minus, Percent, Plus, ScanLine, ShoppingCart, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PosCartCell, PosCartGrid, PosCartRow, PosCartSummary, type PosCartColumn } from "./pos-components/PosCartGrid";
import { RetailPhotoGallery } from "@/pages/retail/RetailProductImage";
import { RetailCameraScanner } from "./RetailCameraScanner";
import { RetailScanFeedback } from "./RetailScanFeedback";
import { money, retailItemBrandCategory, type CartLine, type RetailPosItem, type ScanOutcome } from "./retailPosTypes";
import { retailUnitsRemaining } from "./useRetailCartState";
import type { RetailPricedLinePreview } from "./retailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

interface RetailErpPosSaleGridProps {
  cart: CartLine[];
  pricingLines: RetailPricedLinePreview[];
  units: number;
  total: number;
  onDecrease: (variantId: number) => void;
  onIncrease: (line: CartLine) => void;
  onAdjust: (line: CartLine) => void;
  onRateAdjust: (line: CartLine) => void;
  onRemove: (variantId: number) => void;
}

const RETAIL_CART_COLUMNS: PosCartColumn[] = [
  { key: "item", label: "Item", width: "flex-1 min-w-[220px]" },
  { key: "quantity", label: "Qty", width: "w-[98px] shrink-0", headerClassName: "justify-center" },
  { key: "rate", label: "Rate", width: "w-[85px] shrink-0", headerClassName: "justify-end" },
  { key: "amount", label: "Amt", width: "w-[100px] shrink-0", headerClassName: "justify-end" },
  { key: "actions", label: "Actions", width: "w-[82px] shrink-0", headerClassName: "justify-center" },
];

/** The shared POS cart grid, with exact retail variant IDs and a photo viewer. */
export function RetailErpPosSaleGrid({
  cart,
  pricingLines,
  units,
  total,
  onDecrease,
  onIncrease,
  onAdjust,
  onRateAdjust,
  onRemove,
}: RetailErpPosSaleGridProps) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <PosCartGrid
      id="retail-pos-cart"
      columns={RETAIL_CART_COLUMNS}
      minWidthClassName="min-w-[600px]"
      emptyMessage="Type to search or scan an item from the sidebar…"
      summary={<PosCartSummary itemCount={cart.length} quantity={units} total={money(total)} />}
    >
      {cart.map((line, rowIndex) => {
        const priced = pricingLines.find((entry) => entry.variantId === line.variantId);
        const adjusted = line.priceOverride != null || (line.discountType ?? "none") !== "none";
        const rate = priced?.unitPrice ?? line.priceOverride ?? line.promotion?.promotionPrice ?? line.price;
        const amount = priced?.lineTotal ?? rate * line.cartQuantity;
        return (
          <PosCartRow key={line.variantId} index={rowIndex} className="text-sm" data-testid="cart-line">
            <PosCartCell width={RETAIL_CART_COLUMNS[0].width} className="flex items-center gap-2 p-2">
              <RetailPhotoGallery
                images={line.imageUrls ?? []}
                title={`${retailItemBrandCategory(line)} · ${line.color} / ${line.size}`}
                imageClassName="h-12 w-12 rounded-md border"
              />
              <div className="min-w-0 flex-1" data-no-translate>
                <div className="truncate font-semibold">{retailItemBrandCategory(line)}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {line.color} / {line.size}
                </div>
                <div className="truncate font-mono text-[10px] text-muted-foreground">{line.barcode}</div>
                {adjusted && (
                  <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Discount / override applied
                  </div>
                )}
                {line.cartQuantity > line.quantity && (
                  <div className="text-xs text-destructive">Above available stock ({line.quantity})</div>
                )}
              </div>
            </PosCartCell>
            <PosCartCell width={RETAIL_CART_COLUMNS[1].width} className="flex items-center justify-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                onClick={() => onDecrease(line.variantId)}
                aria-label={t("pos.retailErpPosWorkspace.decreaseQuantity", { name: String(line.name) })}
              >
                <Minus className="h-3.5 w-3.5" />
              </Button>
              <span className="min-w-5 text-center font-mono" data-testid={`retail-grid-quantity-${line.variantId}`}>
                {line.cartQuantity}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                disabled={retailUnitsRemaining(line, line.cartQuantity) === 0}
                onClick={() => onIncrease(line)}
                aria-label={t("pos.retailErpPosWorkspace.increaseQuantity", { name: String(line.name) })}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </PosCartCell>
            <PosCartCell
              width={RETAIL_CART_COLUMNS[2].width}
              className="flex items-center justify-end px-2 font-mono text-xs"
              data-no-translate
            >
              <button
                type="button"
                className="min-h-9 w-full rounded border border-border px-1 text-right font-mono hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onRateAdjust(line)}
                aria-label={`Edit rate for ${line.name}`}
                title="Price override"
                data-testid={`retail-grid-rate-${line.variantId}`}
              >
                {money(rate)}
              </button>
            </PosCartCell>
            <PosCartCell
              width={RETAIL_CART_COLUMNS[3].width}
              className="flex items-center justify-end bg-muted/20 px-2 font-mono font-semibold"
              data-no-translate
            >
              {money(amount)}
            </PosCartCell>
            <PosCartCell width={RETAIL_CART_COLUMNS[4].width} className="flex items-center justify-center border-r-0">
              <Button
                type="button"
                size="icon"
                variant={adjusted ? "secondary" : "ghost"}
                className="h-8 w-8"
                onClick={() => onAdjust(line)}
                title={t("pos.retailErpPosWorkspace.discountOrPriceOverride")}
                aria-label={t("pos.retailErpPosWorkspace.lineDiscountOrPriceOverride")}
                data-testid="retail-line-discount"
              >
                <Percent className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                onClick={() => onRemove(line.variantId)}
                title={t("pos.retailErpPosWorkspace.removeItem")}
                aria-label={t("pos.retailErpPosWorkspace.removeFromSale", { name: String(line.name) })}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </PosCartCell>
          </PosCartRow>
        );
      })}
    </PosCartGrid>
  );
}

interface RetailErpPosItemPickerProps {
  items: RetailPosItem[];
  cart?: CartLine[];
  searchText: string;
  onSearchChange: (search: string) => void;
  onBarcodeSubmit: (barcode: string) => void;
  onPick: (item: RetailPosItem) => void;
  scanInputRef: RefObject<HTMLInputElement | null>;
  loading: boolean;
  hasLocation: boolean;
  lastScan: ScanOutcome | null;
}

/** Same side-panel search pattern as ERP POS; photo clicks never select or sell. */
const NO_CART_LINES: CartLine[] = [];

export function RetailErpPosItemPicker({
  items,
  cart = NO_CART_LINES,
  searchText,
  onSearchChange,
  onBarcodeSubmit,
  onPick,
  scanInputRef,
  loading,
  hasLocation,
  lastScan,
}: RetailErpPosItemPickerProps) {
  const { t } = useModuleTranslation(posCatalog);

  const availableCount = useMemo(() => items.filter((item) => item.quantity > 0).length, [items]);
  // Typing in the search box re-renders the picker per keystroke; the rows only
  // change with the result list or the cart, so they receive a stable pick callback.
  const onPickRef = useRef(onPick);
  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);
  const pick = useCallback((item: RetailPosItem) => onPickRef.current(item), []);
  return (
    <Card
      className="flex min-h-[340px] flex-col overflow-hidden xl:sticky xl:top-3 xl:max-h-[min(76vh,760px)]"
      aria-label={t("pos.retailErpPosWorkspace.retailPosItemSelection")}
    >
      <div className="border-b p-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <ScanLine className="h-4 w-4" /> {t("pos.retailErpPosWorkspace.items")}
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {t("pos.retailErpPosWorkspace.exactColorSize")}
          </span>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onBarcodeSubmit(searchText);
          }}
        >
          <div className="relative min-w-0 flex-1">
            <ScanLine className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={scanInputRef}
              autoFocus
              autoComplete="off"
              inputMode="search"
              enterKeyHint="go"
              value={searchText}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={t("pos.retailErpPosWorkspace.scanBarcodeOrSearch")}
              className="pl-9"
              aria-label={t("pos.retailErpPosWorkspace.scanBarcodeOrSearchRetailItems")}
              data-testid="retail-pos-scan"
            />
          </div>
          <RetailCameraScanner onScan={onBarcodeSubmit} />
        </form>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-live="polite">
        {!hasLocation ? (
          <div className="p-5 text-sm text-muted-foreground">
            {t("pos.retailErpPosWorkspace.selectASellingLocationToLoad")}
          </div>
        ) : loading ? (
          <div className="p-5 text-sm text-muted-foreground">{t("pos.retailErpPosWorkspace.loadingVariants")}</div>
        ) : (
          <>
            <RetailPosItemRows items={items} cart={cart} onPick={pick} />
            {!availableCount && (
              <div className="p-5 text-sm text-muted-foreground">
                {t("pos.retailErpPosWorkspace.noMatchingRetailVariants")}
              </div>
            )}
          </>
        )}
      </div>
      {lastScan && (
        <div className="max-h-52 overflow-y-auto border-t p-2">
          <RetailScanFeedback outcome={lastScan} />
        </div>
      )}
      <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
        <span>{t("pos.retailErpPosWorkspace.scanOrSelectAVariantTo")}</span>
        <ShoppingCart className="h-4 w-4" />
      </div>
    </Card>
  );
}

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
              className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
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
              <div className="truncate font-mono text-[10px] text-muted-foreground" data-no-translate>
                {item.barcode}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold" data-no-translate>
                  {item.promotion ? money(item.promotion.promotionPrice) : money(item.price)}
                </span>
                <span className={remaining > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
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
