// Extracted from ./RetailPOSPanels.tsx
import { Minus, Percent, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RetailItemImage } from "./RetailScanFeedback";
import { money, type CartLine } from "./retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** One cart line: exact variant, availability, line adjustment and quantity controls. */
export function RetailCartLineRow({
  line,
  pricedLineTotal,
  onDecrease,
  onIncrease,
  onAdjust,
  onRemove,
}: {
  line: CartLine;
  /** Server-priced line total from the cart preview, when it has loaded. */
  pricedLineTotal: number | null;
  onDecrease: () => void;
  onIncrease: () => void;
  onAdjust: () => void;
  onRemove: () => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const adjusted = line.priceOverride != null || (line.discountType ?? "none") !== "none";
  const listTotal = line.price * line.cartQuantity;
  return (
    <div className="flex items-center gap-3 rounded-lg border p-3" data-testid="cart-line">
      <RetailItemImage item={line} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" data-no-translate>
          {line.brand} · {line.name}
        </div>
        <div className="text-xs text-muted-foreground" data-no-translate>
          <strong className="text-foreground">{line.color}</strong> ·{" "}
          <strong className="text-foreground">{line.size}</strong> · {line.barcode}
        </div>
        <div className={`text-xs ${line.cartQuantity > line.quantity ? "text-destructive" : "text-muted-foreground"}`}>
          <span data-i18n-ui>{t("pos.retailPOSPanels.availableHere")}</span>: {line.quantity}
        </div>
        {adjusted && (
          <div className="text-xs font-medium text-success-soft-foreground" data-no-translate>
            {line.priceOverride != null
              ? `Override ${money(line.priceOverride)}`
              : line.discountType === "percent"
                ? `-${line.discountValue ?? 0}%`
                : `-${money(line.discountValue ?? 0)} / unit`}
            {line.discountReason ? ` · ${line.discountReason}` : ""}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          <Button
            size="icon"
            variant="outline"
            className="h-11 w-11 xl:h-8 xl:w-8"
            aria-label={t("pos.retailPOSPanels.decreaseQuantity")}
            onClick={onDecrease}
          >
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-8 text-center text-sm font-medium">{line.cartQuantity}</span>
          <Button
            size="icon"
            variant="outline"
            className="h-11 w-11 xl:h-8 xl:w-8"
            aria-label={t("pos.retailPOSPanels.increaseQuantity")}
            onClick={onIncrease}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <span className="ms-auto text-sm font-semibold" data-no-translate>
            {adjusted && (
              <span className="me-1 text-xs font-normal text-muted-foreground line-through">{money(listTotal)}</span>
            )}
            {money(pricedLineTotal ?? listTotal)}
          </span>
          <Button
            size="icon"
            variant={adjusted ? "default" : "outline"}
            className="h-11 w-11 xl:h-8 xl:w-8"
            aria-label={t("pos.retailPOSPanels.lineDiscountOrPriceOverride")}
            onClick={onAdjust}
            data-testid="retail-line-discount"
          >
            <Percent className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-11 w-11 xl:h-8 xl:w-8"
            aria-label={t("pos.retailPOSPanels.removeFromCart")}
            onClick={onRemove}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
