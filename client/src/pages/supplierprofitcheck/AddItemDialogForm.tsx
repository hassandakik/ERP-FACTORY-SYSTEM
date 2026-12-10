// Extracted from ./SupplierProfitCheckDialogs.tsx
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useSupplierProfitCheckModel } from "./useSupplierProfitCheckModel";

export type ProfitModel = ReturnType<typeof useSupplierProfitCheckModel>;

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function PriceField({
  label,
  value,
  setValue,
  testId,
}: {
  label: string;
  value: string;
  setValue: (value: string) => void;
  testId: string;
}) {
  return (
    <Field label={`${label} (optional)`}>
      <div className="relative">
        <span className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">$</span>
        <NumericInput
          min="0"
          step="0.01"
          placeholder="0.00"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="ps-6 font-mono"
          data-testid={testId}
        />
      </div>
    </Field>
  );
}

export function AddItemDialogForm({ model, reset }: { model: { model: ProfitModel }["model"]; reset: () => void }) {
  return (
    <Dialog
      open={model.showAddItemDialog}
      onOpenChange={(open) => {
        model.setShowAddItemDialog(open);
        if (!open) reset();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="w-5 h-5" /> Add Item to Stock
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Create a new stock item that will immediately appear in this supplier's analysis.
          </p>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
            <Field label="Code *">
              <Input
                placeholder="e.g. ITEM-001"
                value={model.newItemCode}
                onChange={(event) => model.setNewItemCode(event.target.value.toUpperCase())}
                className="font-mono"
                data-testid="input-new-item-code"
              />
            </Field>
            <Field label="Name *">
              <Input
                placeholder="Item name"
                value={model.newItemName}
                onChange={(event) => model.setNewItemName(event.target.value)}
                data-testid="input-new-item-name"
              />
            </Field>
          </div>
          <Field label="Stock Group">
            <Select value={model.newItemGroupId} onValueChange={model.setNewItemGroupId}>
              <SelectTrigger data-testid="select-new-item-group">
                <SelectValue placeholder="No group (optional)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No group</SelectItem>
                {model.stockGroups.map((group) => (
                  <SelectItem key={group.id} value={String(group.id)}>
                    {group.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <PriceField
              label="Dubai Price"
              value={model.newItemDubaiPrice}
              setValue={model.setNewItemDubaiPrice}
              testId="input-new-item-dubai-price"
            />
            <PriceField
              label="Avg Sell Price"
              value={model.newItemAvgSell}
              setValue={model.setNewItemAvgSell}
              testId="input-new-item-avg-sell"
            />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => model.setShowAddItemDialog(false)}
            disabled={model.addItemMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (!model.newItemCode.trim() || !model.newItemName.trim()) {
                model.toast({ title: "Code and name are required", variant: "destructive" });
                return;
              }
              model.addItemMutation.mutate({
                code: model.newItemCode.trim(),
                name: model.newItemName.trim(),
                supplierId: Number(model.supplierId),
                stockGroupId:
                  model.newItemGroupId && model.newItemGroupId !== "none" ? Number(model.newItemGroupId) : undefined,
                dubaiPrice: model.newItemDubaiPrice ? Number(model.newItemDubaiPrice) : undefined,
                avgSellPrice: model.newItemAvgSell ? Number(model.newItemAvgSell) : undefined,
              });
            }}
            disabled={model.addItemMutation.isPending || !model.newItemCode.trim() || !model.newItemName.trim()}
            data-testid="button-confirm-add-item"
          >
            {model.addItemMutation.isPending ? (
              <>
                <Loader2 className="w-4 h-4 me-2 animate-spin" />
                Adding…
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 me-2" />
                Add Item
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
