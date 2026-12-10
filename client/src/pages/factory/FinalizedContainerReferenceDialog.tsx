import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, Minus, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { OrderDetail } from "./factoryinvoicedetail/types";

export function FinalizedContainerReferenceDialog({ order }: { order: OrderDetail }) {
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<"add" | "remove">("add");
  const [reference, setReference] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const { toast } = useToast();

  const reset = () => {
    setReference("");
    setUnitPrice("");
    setReason("");
    setConfirmed(false);
  };
  const matched = (order.bales ?? []).find(b => b.baleReference.toLowerCase() === reference.trim().toLowerCase());
  const mutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/factory/finalized-sale-returns/apply", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          expectedTotal: String(order.grandTotal),
          reason: reason.trim(),
          confirmReturn: confirmed,
          referenceCorrection: {
            action, reference: reference.trim(), expectedQty: Number(order.totalQtyBales),
            ...(action === "add" && unitPrice.trim() ? { unitPrice: unitPrice.trim() } : {}),
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to correct this invoice.");
      return data as { reference: string; originalTotal: string; revisedTotal: string };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries();
      toast({
        title: action === "add" ? "REF added to finalized invoice" : "REF returned to stock",
        description: result.reference + " · Invoice total: " + result.originalTotal + " → " + result.revisedTotal,
      });
      reset();
      setOpen(false);
    },
    onError: (error: Error) => toast({ title: "Correction not saved", description: error.message, variant: "destructive" }),
  });
  const canSubmit = reference.trim().length > 0 && reason.trim().length >= 5 && confirmed &&
    (action === "remove" || !unitPrice.trim() || /^\d{1,12}(?:\.\d{1,6})?$/.test(unitPrice.trim()));
  return (
    <>
      <Button variant="outline" onClick={() => { reset(); setAction("add"); setOpen(true); }} data-testid="button-edit-finalized-refs">
        <ScanLine className="mr-2 h-4 w-4" /> Add / Remove REF
      </Button>
      <Dialog open={open} onOpenChange={value => { if (!mutation.isPending) { setOpen(value); if (!value) reset(); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Correct finalized container</DialogTitle>
            <DialogDescription>{order.containerNumber || order.invoiceNumber} · {order.totalQtyBales} REFs · Total {order.grandTotal}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant={action === "add" ? "default" : "outline"} disabled={mutation.isPending}
                onClick={() => { setAction("add"); reset(); }}>
                <Plus className="mr-2 h-4 w-4" /> Add REF
              </Button>
              <Button type="button" variant={action === "remove" ? "default" : "outline"} disabled={mutation.isPending}
                onClick={() => { setAction("remove"); reset(); }}>
                <Minus className="mr-2 h-4 w-4" /> Remove REF
              </Button>
            </div>
            <div className="space-y-1">
              <Label htmlFor="finalized-ref">Bale reference / barcode</Label>
              <Input id="finalized-ref" autoFocus keepAutoFocusOnPhone value={reference} maxLength={100} disabled={mutation.isPending}
                onChange={e => { setReference(e.target.value); setConfirmed(false); }} placeholder="Scan or enter exact REF" />
              {matched && <p className="text-sm text-muted-foreground">{matched.baleName} · {matched.weight} kg · {matched.priceUsed}</p>}
            </div>
            {action === "add" && (
              <div className="space-y-1">
                <Label htmlFor="finalized-unit-price">Unit selling price (optional)</Label>
                <Input id="finalized-unit-price" inputMode="decimal" value={unitPrice} disabled={mutation.isPending}
                  onChange={e => { setUnitPrice(e.target.value); setConfirmed(false); }} placeholder="Use invoice / proforma price" />
                <p className="text-xs text-muted-foreground">Leave blank to use the existing invoice or linked proforma rate. For a new article without a rate, enter the agreed price per bale.</p>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="finalized-ref-reason">Reason</Label>
              <Input id="finalized-ref-reason" value={reason} maxLength={500} disabled={mutation.isPending}
                onChange={e => { setReason(e.target.value); setConfirmed(false); }} placeholder="Reason for correcting the loading" />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirmed} disabled={mutation.isPending}
                onChange={e => setConfirmed(e.target.checked)} className="mt-1" />
              {action === "add" ? "I confirm this physical REF belongs in the container." : "I confirm this physical REF is no longer in the container and is returned to stock."}
            </label>
            <p className="text-xs text-muted-foreground">The invoice stays finalized. Stock, accounting, totals and exports will be updated together.</p>
            <Button className="w-full" disabled={!canSubmit || mutation.isPending}
              variant={action === "remove" ? "destructive" : "default"} onClick={() => mutation.mutate()}
              data-testid="button-save-finalized-ref">
              {mutation.isPending ? "Saving..." : action === "add" ? "Add REF & update invoice" : "Remove REF & update invoice"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
