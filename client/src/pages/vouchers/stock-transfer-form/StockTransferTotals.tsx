import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function StockTransferTotals({ model }: { model: StockTransferFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { isPOS, formatAmount } = model;
  const { transferEntries, transferTotal } = model.lines;
  return (
    <div className={isPOS ? "pos-transfer-totals border-t p-4" : "border-t bg-muted/20 p-4"}>
      <div className="flex flex-wrap justify-end items-center gap-2 sm:gap-8 max-w-lg ms-auto">
        <div className="text-xs text-muted-foreground">{t("vouchers.totalItems")}</div>
        <div
          className={isPOS ? "pos-transfer-total-value text-xs font-mono font-medium" : "text-xs font-mono font-medium"}
        >
          {transferEntries.filter((entry) => entry.stockItemId > 0).length}
        </div>
        <div className="text-xs text-muted-foreground">{t("vouchers.totalQty")}</div>
        <div
          className={isPOS ? "pos-transfer-total-value text-xs font-mono font-medium" : "text-xs font-mono font-medium"}
        >
          {Math.floor(transferEntries.reduce((sum, entry) => sum + parseFloat(entry.quantity || "0"), 0))}
        </div>
        {!isPOS && (
          <>
            <div className="text-xs font-semibold">{t("vouchers.grandTotal")}</div>
            <div className="text-sm font-bold font-mono" data-testid="text-transfer-total">
              {formatAmount(transferTotal)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
