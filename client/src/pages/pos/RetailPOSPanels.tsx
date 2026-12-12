import { Minus, Percent, Plus, Printer, Repeat, RotateCcw, Trash2 } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/page-state";
import { RetailItemImage } from "./RetailScanFeedback";
import { money, type CartLine, type RetailSale } from "./retailPosTypes";
import type { RetailReceiptPaperWidth } from "./retailReceipt";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
                  ? "Customer account credited"
                  : payment.method === "credit"
                    ? payment.paymentType === "refund"
                      ? "Credit reversed"
                      : "On account (unpaid)"
                    : payment.paymentType === "refund"
                      ? "Refund"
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

/** Recent sales at the location, with per-unit returns, exchange and cancellation. */
export function RetailRecentSalesCard({
  sales,
  isLoading,
  returnPending,
  cancelPending,
  onPrint,
  onReturnOne,
  onExchange,
  onCancel,
}: {
  sales: RetailSale[];
  isLoading: boolean;
  returnPending: boolean;
  cancelPending: boolean;
  onPrint: (sale: RetailSale) => void;
  onReturnOne: (sale: RetailSale, item: RetailSale["items"][number]) => void;
  onExchange: (sale: RetailSale) => void;
  onCancel: (sale: RetailSale) => void;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t("pos.retailPOSPanels.recentRetailSalesReturns")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {sales.map((sale) => (
          <div key={sale.id} className="rounded-lg border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>{tNode("pos.retailPOSPanels.sale", { id: sale.id })}</strong>
                <span className="ms-2 text-xs text-muted-foreground">{new Date(sale.createdAt).toLocaleString()}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold">{money(sale.totalAmount)}</span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{sale.status}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  aria-label={t("pos.retailPOSPanels.printReceipt")}
                  onClick={() => onPrint(sale)}
                >
                  <Printer className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <SoldItems sale={sale} returnPending={returnPending} onReturnOne={onReturnOne} />
            {sale.status === "completed" && (
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => onExchange(sale)}>
                  <Repeat className="me-1 h-3.5 w-3.5" /> {t("pos.retailPOSPanels.exchange")}
                </Button>
                <Button size="sm" variant="ghost" disabled={cancelPending} onClick={() => onCancel(sale)}>
                  {t("pos.retailPOSPanels.cancelReverseSale")}
                </Button>
              </div>
            )}
          </div>
        ))}
        {!isLoading && !sales.length && <EmptyState title={t("pos.retailPOSPanels.noRetailSalesAtThisLocation")} />}
      </CardContent>
    </Card>
  );
}

function SaleItemOrigin({ item }: { item: RetailSale["items"][number] }) {
  const origin = item.sackOrigin;
  if (!origin) return null;
  return (
    <span className="block text-xs text-muted-foreground">
      {origin.sacks.map((s) => `${s.sackReference}: ${s.quantity}`).join(" · ")}
      {origin.legacyQuantity ? ` · Untracked: ${origin.legacyQuantity}` : ""}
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

function SoldItems({
  sale,
  returnPending,
  onReturnOne,
}: {
  sale: RetailSale;
  returnPending: boolean;
  onReturnOne: (sale: RetailSale, item: RetailSale["items"][number]) => void;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  return (
    <div className="space-y-1.5">
      {sale.items.map((item) => {
        const remaining = Math.max(0, item.quantity - item.returnedQuantity);
        return (
          <div key={item.id} className="flex items-center gap-2 text-sm">
            <RetailItemImage item={item} className="h-9 w-9" />
            <span className="min-w-0 flex-1 truncate" data-no-translate>
              {item.name} · {item.color} · {item.size} <span className="text-muted-foreground">× {item.quantity}</span>
              <SaleItemOrigin item={item} />
            </span>
            {item.returnedQuantity > 0 && (
              <span className="text-xs text-muted-foreground">
                {tNode("pos.retailPOSPanels.returned", { returnedQuantity: item.returnedQuantity })}
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={sale.status !== "completed" || remaining < 1 || returnPending}
              onClick={() => onReturnOne(sale, item)}
            >
              <RotateCcw className="me-1 h-3.5 w-3.5" />
              {t("pos.retailPOSPanels.return1")}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
