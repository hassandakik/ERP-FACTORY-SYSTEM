import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StockItemCombobox } from "@/components/vouchers/StockItemCombobox";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { requestId, spPost } from "@/pages/poimport/SpPOImportSpPost";
import type { SpContainerDetail } from "@/pages/containers/types";
import { poSnapshot, poTotals, type PoRow } from "@shared/freshStartPo";
import { fmt2 } from "./useSpContainerDetailViewState";

type Product = { id: number; name: string; code: string; active: boolean };

function initialRows(invoice: SpContainerDetail): PoRow[] {
  return invoice.lines.map(({ id, stockItemId, qty, unitRateUsd }) => ({
    id, stockItemId: stockItemId ?? 0, qty, unitRateUsd,
  }));
}

export function FreshStartPoEditor({ invoice }: { invoice: SpContainerDetail }) {
  const [draft, setDraft] = useState<SpContainerDetail | null>(null);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setDraft(invoice)}>Edit PO</Button>
      {draft && <OrderDialog invoice={draft} close={() => setDraft(null)} />}
    </>
  );
}

function OrderDialog({ invoice, close }: { invoice: SpContainerDetail; close: () => void }) {
  const { toast } = useToast();
  const [rows, setRows] = useState(() => initialRows(invoice));
  const expected = poSnapshot(invoice, initialRows(invoice));
  const totals = poTotals(invoice, rows);
  const changed = expected !== poSnapshot(invoice, rows);
  const products = useQuery<Product[]>({ queryKey: [API.stockItems.light.path] });
  const options = (products.data ?? []).filter((p) => p.active !== false)
    .map((p) => ({ id: p.id, name: p.code + " · " + p.name }));
  const save = useMutation({
    mutationFn: () => spPost("/api/sp/golden-coast/phase8/containers/import-excel", {
      action: "revise-po", containerId: invoice.id, expected, lines: rows,
    }, requestId()),
    onSuccess: async () => {
      const path = "/api/sp/containers/" + invoice.id;
      await Promise.all([path, path + "/line-preview", "/api/sp/containers", "/api/sp/report/payable", API.vouchers.root.path]
        .map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toast({ title: "Purchase order updated", description: invoice.invoiceNumber });
      close();
    },
  });

  function change(index: number, patch: Partial<PoRow>) {
    setRows((current) => current.map((row, i) => i === index ? { ...row, ...patch } : row));
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) close(); }}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Edit PO · {invoice.invoiceNumber}</DialogTitle>
          <DialogDescription>
            Enter USD prices before the {Number(invoice.discountPct)}% discount. Saving updates the goods in transit voucher.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {products.isError && <p role="alert">Products could not load. Reopen the editor to retry.</p>}
          <fieldset disabled={save.isPending} className="min-w-0 space-y-3">
            {rows.map((row, i) => {
              const selected = options.find((product) => product.id === row.stockItemId);
              const source = invoice.lines.find((line) => line.id === row.id);
              return (
                <div key={row.id ?? "new-" + i} className="grid grid-cols-2 gap-2 border-b pb-3 md:grid-cols-[minmax(0,1fr)_7rem_9rem_8rem_auto] md:items-end">
                  <div className="col-span-2 min-w-0 overflow-hidden md:col-span-1">
                    <div className="truncate text-xs text-muted-foreground">{i + 1}. {selected?.name || source?.description || "Product"}</div>
                    <StockItemCombobox value={selected ?? null} stockItems={options} rowIndex={i}
                      ariaLabel={"Product " + (i + 1)} onChange={(stockItemId) => change(i, { stockItemId })} />
                  </div>
                  <label className="text-xs">Quantity
                    <Input inputMode="decimal" value={row.qty} onChange={(e) => change(i, { qty: e.target.value })} />
                  </label>
                  <label className="text-xs">Unit price (USD)
                    <Input inputMode="decimal" value={row.unitRateUsd} onChange={(e) => change(i, { unitRateUsd: e.target.value })} />
                  </label>
                  <div className="text-end tabular-nums">
                    <div className="text-xs text-muted-foreground">Net {totals?.lines[i]?.rate ?? "—"}</div>
                    {totals ? fmt2(totals.lines[i].amount) : "—"}
                  </div>
                  <Button variant="ghost" aria-label={"Remove line " + (i + 1)}
                    onClick={() => setRows(rows.filter((_, index) => index !== i))}>Remove</Button>
                </div>
              );
            })}
            <Button variant="outline" disabled={rows.length >= 100}
              onClick={() => setRows([...rows, { id: null, stockItemId: 0, qty: "1", unitRateUsd: "" }])}>
              + Add product
            </Button>
          </fieldset>
        </DialogBody>
        <DialogFooter className="flex-wrap items-center gap-2">
          <div className="me-auto text-sm">
            {totals ? (
              <>
                <div>Qty {totals.quantity} · Items {fmt2(totals.items)} · Charges {fmt2(totals.charges)}</div>
                <strong>Grand total {fmt2(invoice.invoiceTotalUsd)} → {fmt2(totals.total)}</strong>
              </>
            ) : "Select at least one product and enter positive quantities and prices with up to four decimals."}
            {save.error && <p role="alert" className="text-destructive">{save.error.message}</p>}
          </div>
          <Button variant="outline" disabled={save.isPending} onClick={close}>Cancel</Button>
          <Button disabled={!changed || !totals || save.isPending || !products.data} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save PO"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
