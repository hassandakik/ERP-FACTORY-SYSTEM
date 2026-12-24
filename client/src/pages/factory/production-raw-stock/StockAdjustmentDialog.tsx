import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Plus } from "lucide-react";
import type { RawStockRow } from "./RawStockTable";

import { toIsoLocalDate } from "@/lib/format/dates";
const DATE_INPUT = { type: "date", "aria-label": "Date" } as const;

export interface StockAdjustmentPayload {
  type: string;
  kg: string;
  costPerKg: string;
  currencyCode: string;
  supplierId: number | null;
  materialLabel: string | null | undefined;
  notes: string;
  reference: string;
  date: string;
}

interface MutationLike<TVars> {
  isPending: boolean;
  mutate: (vars: TVars) => void;
}

interface StockAdjustmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adjustingRow: RawStockRow | null;
  createAdjustmentMutation: MutationLike<StockAdjustmentPayload>;
  wrapAdminAction: (action: () => void, title: string) => void;
}

export function StockAdjustmentDialog({
  open,
  onOpenChange,
  adjustingRow,
  createAdjustmentMutation,
  wrapAdminAction,
}: StockAdjustmentDialogProps) {
  const [adjType, setAdjType] = useState<"ADD" | "REMOVE">("ADD");
  const [adjKg, setAdjKg] = useState("");
  const [adjCostPerKg, setAdjCostPerKg] = useState("");
  const [adjCurrency] = useState("USD");
  const [adjNotes, setAdjNotes] = useState("");
  const [adjReference, setAdjReference] = useState("");
  const [adjDate, setAdjDate] = useState(() => toIsoLocalDate(new Date()));

  // The "Update Cost per KG" type is retired (accounting audit phase 19 C):
  // supplier costs change through the reviewed bale re-cost only.
  const handleSubmit = () => {
    createAdjustmentMutation.mutate({
      type: adjType === "ADD" ? "ADD" : "REMOVE",
      kg: adjKg,
      costPerKg: adjCostPerKg || "0",
      currencyCode: adjCurrency,
      supplierId: adjustingRow?.supplierId ?? null,
      materialLabel: adjustingRow?.supplierName,
      notes: adjNotes,
      reference: adjReference,
      date: adjDate,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5" />
            {`Adjust Stock: ${adjustingRow?.supplierName}`}
          </DialogTitle>
          <DialogDescription>Manually add or remove stock.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Adjustment Type</Label>
            <Select
              value={adjType}
              onValueChange={(v) => {
                if (v === "ADD" || v === "REMOVE") setAdjType(v);
              }}
            >
              <SelectTrigger aria-label="Adjustment Type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ADD">Add Stock (+)</SelectItem>
                <SelectItem value="REMOVE">Remove Stock (-)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Date</Label>
            <Input {...DATE_INPUT} value={adjDate} onChange={(e) => setAdjDate(e.target.value)} />
          </div>

          <div className="space-y-1">
            <Label>Quantity (KG)</Label>
            <NumericInput step="0.001" value={adjKg} onChange={(e) => setAdjKg(e.target.value)} placeholder="0.000" />
          </div>

          <div className="space-y-1">
            <Label>Cost per KG ($)</Label>
            <NumericInput
              step="0.0001"
              value={adjCostPerKg}
              onChange={(e) => setAdjCostPerKg(e.target.value)}
              placeholder="0.0000"
            />
          </div>

          <div className="space-y-1">
            <Label>Reference (optional)</Label>
            <Input value={adjReference} onChange={(e) => setAdjReference(e.target.value)} placeholder="e.g. Inv #123" />
          </div>
          <div className="space-y-1">
            <Label>Notes (optional)</Label>
            <Textarea
              value={adjNotes}
              onChange={(e) => setAdjNotes(e.target.value)}
              placeholder="Adjustment reason..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => wrapAdminAction(handleSubmit, "Adjust Stock")}
              disabled={createAdjustmentMutation.isPending}
            >
              {createAdjustmentMutation.isPending ? "Saving..." : "Save Adjustment"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
