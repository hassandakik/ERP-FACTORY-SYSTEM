// Extracted from ./RetailPOS.tsx
import { ShoppingCart } from "lucide-react";
import { PosSaleSubmitButton } from "./pos-components/PosSaleHeader";
import { money } from "./retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** Phone and tablet checkout bar: cart size, total and Complete Sale under the workspace. */
export function RetailPOSMobileCartBar({
  units,
  total,
  canCompleteSale,
  pending,
  onComplete,
}: {
  units: number;
  total: number;
  canCompleteSale: boolean;
  pending: boolean;
  onComplete: () => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 backdrop-blur-sm xl:hidden">
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <button
          type="button"
          className="min-w-0 flex-1 text-start"
          onClick={() => document.getElementById("retail-pos-cart")?.scrollIntoView({ behavior: "smooth" })}
        >
          <div className="text-xs text-muted-foreground">
            <ShoppingCart className="me-1 inline h-3.5 w-3.5" />
            {units} · <span data-i18n-ui>{t("pos.retailPOSMobileCartBar.viewCart")}</span>
          </div>
          <div className="text-lg font-semibold">{money(total)}</div>
        </button>
        <PosSaleSubmitButton
          className="h-12 px-6 text-base"
          disabled={!canCompleteSale}
          onClick={onComplete}
          pending={pending}
          pendingLabel="Completing sale…"
          label={t("pos.retailPOSMobileCartBar.completeSale")}
          showIcon={false}
        />
      </div>
    </div>
  );
}
