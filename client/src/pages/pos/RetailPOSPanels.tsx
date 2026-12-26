import { ExportButton } from "@/components/export/ReportExportMenu";
import { money, type RetailSale } from "./retailPosTypes";
import type { RetailReceiptPaperWidth } from "./retailReceipt";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** Summary of the sale just completed, with its tenders and a reprint button. */
export function RetailLastSaleSummary({
  sale,
  onPrint,
  paperWidth,
  onPaperWidthChange,
}: {
  sale: RetailSale;
  onPrint: () => void;
  paperWidth: RetailReceiptPaperWidth;
  onPaperWidthChange: (width: RetailReceiptPaperWidth) => void;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm" data-testid="last-sale">
      <div className="flex items-center justify-between gap-2">
        <strong>{tNode("pos.retailPOSPanels.sale", { id: sale.id })}</strong>
        <span>{money(sale.totalAmount)}</span>
      </div>
      <LastSaleItemList sale={sale} />
      {sale.payments?.length ? (
        <div className="mt-2 border-t pt-2 text-xs text-muted-foreground">
          {sale.payments.map((payment) => (
            <div key={payment.id} className="flex justify-between">
              <span>
                {payment.method === "store_credit"
                  ? t("pos.customerAccountCredited")
                  : payment.method === "credit"
                    ? payment.paymentType === "refund"
                      ? t("pos.creditReversed")
                      : t("pos.onAccountUnpaid")
                    : payment.paymentType === "refund"
                      ? t("pos.refund")
                      : payment.method}
              </span>
              <span>{money(payment.amount)}</span>
            </div>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label htmlFor="retail-receipt-width" className="sr-only">
          {t("pos.retailPOSPanels.thermalReceiptPaperWidth")}
        </label>
        <Select value={String(paperWidth)} onValueChange={(v) => onPaperWidthChange(v === "58" ? 58 : 80)}>
          <SelectTrigger
            id="retail-receipt-width"
            aria-label={t("pos.retailPOSPanels.thermalReceiptPaperWidth")}
            data-testid="retail-receipt-paper-width"
            className="h-9 w-auto text-sm"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="80">{t("pos.retailPOSPanels.t80Mm")}</SelectItem>
            <SelectItem value="58">{t("pos.retailPOSPanels.t58Mm")}</SelectItem>
          </SelectContent>
        </Select>
        <ExportButton
          kind="print"
          label={t("pos.retailPOSPanels.printReceipt")}
          size="sm"
          variant="outline"
          className="min-w-[130px] flex-1"
          onClick={onPrint}
        />
      </div>
    </div>
  );
}

function SaleItemOrigin({ item }: { item: RetailSale["items"][number] }) {
  const { t } = useModuleTranslation(posCatalog);
  const origin = item.sackOrigin;
  if (!origin) return null;
  return (
    <span className="block text-xs text-muted-foreground">
      {origin.sacks.map((s) => `${s.sackReference}: ${s.quantity}`).join(" · ")}
      {origin.legacyQuantity ? ` ${t("pos.untracked", { legacyQuantity: origin.legacyQuantity })}` : ""}
    </span>
  );
}

function LastSaleItemList({ sale }: { sale: RetailSale }) {
  return (
    <div className="mt-1 space-y-0.5 text-xs text-muted-foreground" data-no-translate>
      {sale.items.map((item) => (
        <div key={item.id}>
          {item.quantity} × {item.name} · {item.color} · {item.size}
          <SaleItemOrigin item={item} />
        </div>
      ))}
    </div>
  );
}
