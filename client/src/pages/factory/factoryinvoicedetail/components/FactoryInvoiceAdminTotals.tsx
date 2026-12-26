import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
const formatTotal = (value: number) => formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/**
 * Admin-only invoice totals. The analytics "no charges" view shows the bale
 * subtotal alone; the normal view shows subtotal, charges and grand total.
 */
export function FactoryInvoiceAdminTotals({
  viewWithoutCharges,
  subtotal,
  totalCharges,
  grandTotal,
}: {
  viewWithoutCharges: boolean;
  subtotal: number;
  totalCharges: number;
  grandTotal: number;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return viewWithoutCharges ? (
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold">{t("factory-sales.invoiceTotalNoCharges")}</span>
      <span className="font-mono font-bold text-lg" data-testid="text-no-charges-total">
        {formatTotal(subtotal)}
      </span>
    </div>
  ) : (
    <>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span>{t("factory-sales.subtotalBales")}</span>
        <span className="font-mono" data-testid="text-subtotal">
          {formatTotal(subtotal)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span>{t("factory-sales.totalCharges")}</span>
        <span className="font-mono" data-testid="text-total-charges">
          {formatTotal(totalCharges)}
        </span>
      </div>
      <div className="border-t pt-2 flex items-center justify-between gap-2">
        <span className="font-semibold">{t("factory-sales.grandTotal")}</span>
        <span className="font-mono font-bold text-lg" data-testid="text-grand-total">
          {formatTotal(grandTotal)}
        </span>
      </div>
    </>
  );
}
