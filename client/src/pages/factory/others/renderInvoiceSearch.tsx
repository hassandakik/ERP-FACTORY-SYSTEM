import { formatFixed } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFactoryFinalizedSaleReturnsState } from "./useFactoryFinalizedSaleReturnsState";

export function renderInvoiceSearch(model: ReturnType<typeof useFactoryFinalizedSaleReturnsState>) {
  return (
    <div className="space-y-2">
      <Label htmlFor="return-invoice-search">{model.copy.searchLabel}</Label>
      <Input
        id="return-invoice-search"
        value={model.search}
        onChange={(e) => model.setSearch(e.target.value)}
        placeholder={model.copy.searchPlaceholder}
      />
      <div className="max-h-48 overflow-auto rounded border">
        {model.invoices.length === 0 && <p className="p-3 text-sm text-muted-foreground">{model.copy.noInvoices}</p>}
        {model.invoices.map((invoice) => (
          <button
            key={invoice.id}
            type="button"
            onClick={() => {
              model.setOrderId(invoice.id);
              model.setSelected([]);
              model.setResult(null);
            }}
            className={
              "flex w-full justify-between gap-2 border-b p-3 text-start text-sm hover:bg-muted " +
              (invoice.id === model.orderId ? "bg-muted font-semibold" : "")
            }
          >
            <span>
              {invoice.invoiceNumber} · {invoice.containerNumber || model.copy.noContainer} ·{" "}
              {invoice.customerName || model.copy.customer}
            </span>
            <span className="shrink-0">
              {invoice.quantity} {model.copy.bales} · {formatFixed(invoice.grandTotal)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
