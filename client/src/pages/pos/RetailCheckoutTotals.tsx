// Extracted from ./RetailPOSPosWorkspaceColumnsSection.tsx
import { money, type CartLine } from "./retailPosTypes";
import type { RetailCartPreview } from "./retailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** Subtotal → Discount → Net → Tax lines of the authoritative cart preview. */
export function RetailCheckoutTotals({
  cart,
  ladder,
  settings,
}: {
  cart: readonly CartLine[];
  ladder: RetailCartPreview["pricing"] | null;
  settings: RetailCartPreview["settings"] | null;
}) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="space-y-1 text-sm">
      <div className="flex justify-between">
        <span className="text-muted-foreground">{t("pos.retailCheckoutTotals.subtotal")}</span>
        <span data-testid="cart-list-subtotal">
          {money(ladder?.listSubtotal ?? cart.reduce((sum, line) => sum + line.price * line.cartQuantity, 0))}
        </span>
      </div>
      {Boolean(ladder && ladder.discountTotal > 0) && (
        <>
          <div className="flex justify-between text-destructive" data-testid="cart-discount-total">
            <span>{t("pos.retailCheckoutTotals.discount")}</span>
            <span>-{money(ladder!.discountTotal)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t("pos.retailCheckoutTotals.net")}</span>
            <span>{money(ladder!.subtotal)}</span>
          </div>
        </>
      )}
      {settings?.taxEnabled && (
        <div className="flex justify-between" data-testid="cart-tax">
          <span className="text-muted-foreground">
            {settings.taxLabel}
            {settings.taxRatePercent ? ` (${settings.taxRatePercent}%${settings.taxInclusive ? ", incl." : ""})` : ""}
          </span>
          <span>{money(ladder?.taxAmount ?? 0)}</span>
        </div>
      )}
    </div>
  );
}
