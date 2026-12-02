// Extracted from ./RetailReturnDialog.tsx
import { ArrowLeftRight, RotateCcw, Search, Printer, Minus, Plus } from "lucide-react";
import { DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RetailPhotoGallery } from "@/pages/retail/RetailProductImage";
import { money, type RetailSale } from "./retailPosTypes";
import { RetailPaymentAccountPicker, type RetailPaymentAccounts } from "./RetailPaymentAccountSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export type Destination = "original" | "customer_credit" | "account";

export type ReturnLine = { quantity: number; restock: boolean };

export function RetailReturnDialogContent({
  lookup,
  term,
  setTerm,
  searching,
  locationId,
  sale,
  results,
  onPrint,
  choose,
  setSale,
  setLines,
  onExchange,
  onOpenChange,
  lines,
  updateLine,
  canOverride,
  destination,
  setDestination,
  accounts,
  refundAccount,
  setRefundAccount,
  reason,
  setReason,
  estimatedRefund,
  submitting,
  returned,
  submit,
}: {
  lookup: () => Promise<void>;
  term: string;
  setTerm: Dispatch<SetStateAction<string>>;
  searching: boolean;
  locationId: number | null;
  sale: RetailSale | null;
  results: RetailSale[];
  onPrint: (sale: RetailSale) => void;
  choose: (selected: RetailSale) => void;
  setSale: Dispatch<SetStateAction<RetailSale | null>>;
  setLines: Dispatch<SetStateAction<Record<number, ReturnLine>>>;
  onExchange: (sale: RetailSale) => void;
  onOpenChange: (open: boolean) => void;
  lines: Record<number, ReturnLine>;
  updateLine: (id: number, patch: Partial<ReturnLine>) => void;
  canOverride: boolean;
  destination: Destination;
  setDestination: Dispatch<SetStateAction<Destination>>;
  accounts: RetailPaymentAccounts | undefined;
  refundAccount: string;
  setRefundAccount: Dispatch<SetStateAction<string>>;
  reason: string;
  setReason: Dispatch<SetStateAction<string>>;
  estimatedRefund: number;
  submitting: boolean;
  returned: { saleItemId: number; quantity: number; restock: boolean }[];
  submit: () => Promise<void>;
}) {
  return (
    <DialogContent className="max-h-[94vh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Return or exchange retail items</DialogTitle>
        <DialogDescription>
          Look up the original sale. Only its unreturned items can be refunded, and original prices are preserved.
        </DialogDescription>
      </DialogHeader>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void lookup();
        }}
      >
        <Input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Receipt #, product name, SKU or barcode"
          aria-label="Find original retail sale"
          autoFocus
        />
        <Button type="submit" disabled={searching || !locationId}>
          <Search className="mr-1 h-4 w-4" />
          {searching ? "Finding…" : "Find sale"}
        </Button>
      </form>
      {!sale ? (
        <div className="max-h-[42vh] space-y-2 overflow-auto">
          {results.map((result) => (
            <div key={result.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  Sale #{result.id} · {money(result.totalAmount)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {new Date(result.createdAt).toLocaleString()} · {result.customerName || "Walk-in"} · {result.status}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {result.items.map((line) => `${line.name} ${line.color}/${line.size}`).join(", ")}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onPrint(result)}
                aria-label={`Print sale ${result.id}`}
              >
                <Printer className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                disabled={
                  result.status !== "completed" || !result.items.some((line) => line.quantity > line.returnedQuantity)
                }
                onClick={() => choose(result)}
              >
                Select
              </Button>
            </div>
          ))}
          {!results.length && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Search a receipt or item to find a transaction.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <strong>Sale #{sale.id}</strong>
              <div className="text-xs text-muted-foreground">{sale.customerName || "Walk-in"}</div>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSale(null);
                  setLines({});
                }}
              >
                Back to results
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onExchange(sale);
                  onOpenChange(false);
                }}
              >
                <ArrowLeftRight className="mr-1 h-4 w-4" /> Exchange
              </Button>
            </div>
          </div>
          <div className="max-h-[38vh] space-y-2 overflow-auto">
            {sale.items.map((line) => {
              const available = Math.max(0, line.quantity - line.returnedQuantity);
              const chosen = lines[line.id] ?? { quantity: 0, restock: true };
              return (
                <div key={line.id} className="flex flex-wrap items-center gap-3 rounded-md border p-2">
                  <RetailPhotoGallery
                    images={line.imageUrls ?? []}
                    title={`${line.name} · ${line.color}/${line.size}`}
                    imageClassName="h-12 w-12 rounded"
                  />
                  <div className="min-w-[180px] flex-1 text-sm">
                    <strong>{line.name}</strong>
                    <div className="text-xs text-muted-foreground">
                      {line.color} / {line.size} · {line.barcode}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Remaining {available} · Refund / unit {money(line.grossUnitPrice ?? line.unitPrice)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-8 w-8"
                      disabled={chosen.quantity <= 0}
                      onClick={() => updateLine(line.id, { quantity: chosen.quantity - 1 })}
                      aria-label={`Decrease return quantity for ${line.name}`}
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <span className="w-6 text-center">{chosen.quantity}</span>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-8 w-8"
                      disabled={chosen.quantity >= available}
                      onClick={() => updateLine(line.id, { quantity: chosen.quantity + 1 })}
                      aria-label={`Increase return quantity for ${line.name}`}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={chosen.restock}
                      disabled={!canOverride}
                      onChange={(event) => updateLine(line.id, { restock: event.target.checked })}
                    />
                    Restock
                  </label>
                  {chosen.quantity > 0 && !chosen.restock && (
                    <span className="text-xs text-amber-700 dark:text-amber-300">Damaged / not sellable</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="space-y-1">
            <label htmlFor="retail-refund-destination" className="text-sm font-medium">
              Refund destination
            </label>
            <Select value={destination} onValueChange={(v) => setDestination(v as Destination)}>
              <SelectTrigger id="retail-refund-destination" className="h-9 w-full text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="original">Original tenders (reverse unpaid credit first)</SelectItem>
                <SelectItem value="customer_credit" disabled={!sale.customerId || !canOverride}>
                  Customer account credit (manager)
                </SelectItem>
                <SelectItem value="account" disabled={!canOverride}>
                  Refund from selected cash/bank account (manager)
                </SelectItem>
              </SelectContent>
            </Select>
            {destination === "account" && (
              <RetailPaymentAccountPicker
                accounts={accounts}
                value={refundAccount}
                onValueChange={setRefundAccount}
                ariaLabel="Refund cash or bank account"
                className="mt-2 h-9 w-full rounded-md border bg-background px-3 text-sm"
                testId="retail-refund-account"
              />
            )}
            {sale.customerId && (
              <p className="text-xs text-muted-foreground">
                Unpaid amounts are reversed on the original customer's ledger before any money is refunded.
              </p>
            )}
          </div>
          <Textarea
            placeholder="Return reason / damaged item explanation"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={2000}
            aria-label="Return reason"
          />
          <div className="flex items-center justify-between border-t pt-3">
            <div className="text-sm">
              Estimated refund <strong>{money(estimatedRefund)}</strong>
              <div className="text-xs text-muted-foreground">
                Final amount recalculated from original sale by the server
              </div>
            </div>
            <Button
              type="button"
              disabled={submitting || !returned.length || (destination === "account" && !refundAccount)}
              onClick={() => void submit()}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              {submitting ? "Refunding…" : "Confirm return"}
            </Button>
          </div>
        </div>
      )}
    </DialogContent>
  );
}
