// Shared receipt breakdown for retail sale history and the Daybook voucher dialog.
import { money } from "./retailInventoryTypes";
import { RetailPhotoGallery } from "./RetailProductImage";
import type { RetailSale } from "@/pages/pos/retailPosTypes";

export function SaleBreakdown({
  sale,
  formatAmount = money,
}: {
  sale: RetailSale;
  formatAmount?: (amount: number) => string;
}) {
  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[minmax(0,1fr)_4rem_6rem_6rem] gap-3 px-2 text-xs font-medium text-muted-foreground sm:grid">
        <span>Item</span>
        <span className="text-right">Qty</span>
        <span className="text-right">Rate{sale.taxEnabled ? " (incl. tax)" : ""}</span>
        <span className="text-right">Total</span>
      </div>
      {sale.items.map((item) => {
        const paidUnit = item.grossUnitPrice ?? item.unitPrice;
        const title = [item.brand, item.name].filter(Boolean).join(" · ");
        return (
          <div
            key={item.id}
            className="grid grid-cols-3 items-center gap-3 rounded-md border p-2 text-sm sm:grid-cols-[minmax(0,1fr)_4rem_6rem_6rem]"
            data-testid="retail-sold-item"
          >
            <div className="col-span-3 flex min-w-0 items-center gap-3 sm:col-span-1">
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
            <div className="text-right tabular-nums">
              <span className="block text-xs text-muted-foreground sm:hidden">Qty</span>
              {item.quantity}
            </div>
            <div className="text-right tabular-nums">
              <span className="block text-xs text-muted-foreground sm:hidden">
                Rate{sale.taxEnabled ? " (incl. tax)" : ""}
              </span>
              {formatAmount(paidUnit)}
              {Number(item.lineDiscountAmount ?? 0) > 0 && (
                <div className="text-xs text-destructive">-{formatAmount(item.lineDiscountAmount ?? 0)} discount</div>
              )}
            </div>
            <div className="text-right font-medium tabular-nums">
              <span className="block text-xs font-normal text-muted-foreground sm:hidden">Total</span>
              {formatAmount(item.lineTotal ?? item.quantity * paidUnit)}
            </div>
          </div>
        );
      })}
      {!sale.items.length && <p className="py-2 text-sm text-muted-foreground">No item details are available.</p>}
      <div className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
        <div className="flex justify-between">
          <span>Total quantity</span>
          <span>{sale.items.reduce((sum, item) => sum + item.quantity, 0)}</span>
        </div>
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatAmount(sale.listSubtotal ?? sale.totalAmount)}</span>
        </div>
        {Number(sale.discountTotal ?? 0) > 0 && (
          <div className="flex justify-between text-destructive">
            <span>Discount{sale.orderDiscountReason ? ` · ${sale.orderDiscountReason}` : ""}</span>
            <span>-{formatAmount(sale.discountTotal ?? 0)}</span>
          </div>
        )}
        {sale.taxEnabled && (
          <div className="flex justify-between">
            <span>{sale.taxLabel || "Tax"}</span>
            <span>{formatAmount(sale.taxAmount ?? 0)}</span>
          </div>
        )}
        <div className="flex justify-between text-sm font-semibold text-foreground">
          <span>Sale total</span>
          <span>{formatAmount(sale.totalAmount)}</span>
        </div>
      </div>
    </div>
  );
}
