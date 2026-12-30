import { formatNumber } from "@/lib/format";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

export function OrderCostSummary({
  itemsTotal,
  chargesTotal,
  grandTotal,
  priceSymbol,
}: {
  itemsTotal: string;
  chargesTotal: string;
  grandTotal: string;
  priceSymbol: string;
}) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="rounded-lg border bg-card p-3 flex flex-col justify-between gap-3 tabular-nums">
      <div className="flex items-center justify-between gap-2 px-2">
        <span className="text-muted-foreground">{t("purchaseorderedit.itemsTotal")}</span>
        <strong>
          {priceSymbol}
          {formatNumber(itemsTotal)}
        </strong>
      </div>
      <div className="flex items-center justify-between gap-2 px-2">
        <span className="text-muted-foreground">{t("purchaseorderedit.chargesTotal")}</span>
        <strong>
          {priceSymbol}
          {formatNumber(chargesTotal)}
        </strong>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/15 p-3">
        <span className="font-semibold">{t("purchaseorderedit.grandTotal")}</span>
        <span className="text-xl font-bold">
          {priceSymbol}
          {formatNumber(grandTotal)}
        </span>
      </div>
    </div>
  );
}
