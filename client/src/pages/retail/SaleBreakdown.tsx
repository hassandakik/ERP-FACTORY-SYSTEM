// Shared receipt breakdown for retail sale history and the Daybook voucher dialog.
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { RetailPhotoGallery } from "./RetailProductImage";
import type { RetailSale } from "@/pages/pos/retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function SaleBreakdown({
  sale,
  formatAmount: explicitFormatter,
}: {
  sale: RetailSale;
  formatAmount?: (amount: number) => string;
}) {
  const formatAmount = useReceiptAmountFormatter(explicitFormatter);
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <div className="@container min-w-0 space-y-2">
      <div className="hidden grid-cols-[minmax(0,1fr)_4rem_6rem_6rem] gap-3 px-2 text-xs font-medium text-muted-foreground @min-[540px]:grid">
        <span>{t("retail.saleBreakdown.item")}</span>
        <span className="text-end">{t("retail.saleBreakdown.qty")}</span>
        <span className="text-end">
          {t("retail.saleBreakdown.rate")}
          {sale.taxEnabled ? ` ${t("retail.inclTax")}` : ""}
        </span>
        <span className="text-end">{t("retail.saleBreakdown.total")}</span>
      </div>
      {sale.items.map((item) => {
        const paidUnit = item.grossUnitPrice ?? item.unitPrice;
        const title = [item.brand, item.name].filter(Boolean).join(" · ");
        return (
          <div
            key={item.id}
            className="grid grid-cols-3 items-center gap-3 rounded-md border p-2 text-sm @min-[540px]:grid-cols-[minmax(0,1fr)_4rem_6rem_6rem]"
            data-testid="retail-sold-item"
          >
            <div className="col-span-3 flex min-w-0 items-center gap-3 @min-[540px]:col-span-1">
              <RetailPhotoGallery
                images={item.imageUrls ?? []}
                title={title}
                className="shrink-0"
                imageClassName="h-16 w-16 shrink-0 rounded-md border object-cover"
              />
              <div className="min-w-0 space-y-0.5" data-no-translate>
                <div className="break-words font-medium">{title}</div>
                <div className="text-xs text-muted-foreground">
                  {[item.color, item.size].filter(Boolean).join(" · ")}
                </div>
                <div className="break-all text-xs text-muted-foreground">
                  {[item.code, item.barcode, item.sku].filter(Boolean).join(" · ")}
                </div>
                {item.returnedQuantity > 0 && (
                  <div className="text-xs text-muted-foreground">Returned: {item.returnedQuantity}</div>
                )}
              </div>
            </div>
            <div className="min-w-0 break-words text-end tabular-nums">
              <span className="block text-xs text-muted-foreground @min-[540px]:hidden">
                {t("retail.saleBreakdown.qty")}
              </span>
              {item.quantity}
            </div>
            <div className="text-end tabular-nums">
              <span className="block text-xs text-muted-foreground @min-[540px]:hidden">
                {t("retail.saleBreakdown.rate")}
                {sale.taxEnabled ? ` ${t("retail.inclTax")}` : ""}
              </span>
              {formatAmount(paidUnit)}
              {Number(item.lineDiscountAmount ?? 0) > 0 && (
                <div className="text-xs text-destructive">
                  {tNode("retail.saleBreakdown.discount", {
                    lineDiscountAmount: formatAmount(item.lineDiscountAmount ?? 0),
                  })}
                </div>
              )}
            </div>
            <div className="min-w-0 break-words text-end font-medium tabular-nums">
              <span className="block text-xs font-normal text-muted-foreground @min-[540px]:hidden">
                {t("retail.saleBreakdown.total")}
              </span>
              {formatAmount(item.lineTotal ?? item.quantity * paidUnit)}
            </div>
          </div>
        );
      })}
      {!sale.items.length && (
        <p className="py-2 text-sm text-muted-foreground">{t("retail.saleBreakdown.noItemDetailsAreAvailable")}</p>
      )}
      <SaleBreakdownTotals sale={sale} formatAmount={formatAmount} />
    </div>
  );
}

function useReceiptAmountFormatter(explicitFormatter?: (amount: number) => string) {
  const displayFormatter = useDisplayUsdNumberFormatter();
  return explicitFormatter ?? displayFormatter;
}

function SaleBreakdownTotals({ sale, formatAmount }: { sale: RetailSale; formatAmount: (amount: number) => string }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
      <div className="flex flex-wrap justify-between gap-x-3">
        <span>{t("retail.saleBreakdown.totalQuantity")}</span>
        <span>{sale.items.reduce((sum, item) => sum + item.quantity, 0)}</span>
      </div>
      <div className="flex justify-between">
        <span>{t("retail.saleBreakdown.subtotal")}</span>
        <span>{formatAmount(sale.listSubtotal ?? sale.totalAmount)}</span>
      </div>
      {Number(sale.discountTotal ?? 0) > 0 && (
        <div className="flex justify-between text-destructive">
          <span>
            {t("retail.saleBreakdown.discount2")}
            {sale.orderDiscountReason ? ` · ${sale.orderDiscountReason}` : ""}
          </span>
          <span>-{formatAmount(sale.discountTotal ?? 0)}</span>
        </div>
      )}
      {sale.taxEnabled && (
        <div className="flex justify-between">
          <span>{sale.taxLabel || t("retail.tax")}</span>
          <span>{formatAmount(sale.taxAmount ?? 0)}</span>
        </div>
      )}
      <div className="flex justify-between text-sm font-semibold text-foreground">
        <span>{t("retail.saleBreakdown.saleTotal")}</span>
        <span>{formatAmount(sale.totalAmount)}</span>
      </div>
    </div>
  );
}
