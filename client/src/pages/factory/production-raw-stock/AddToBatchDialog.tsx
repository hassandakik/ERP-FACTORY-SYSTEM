import { ViewUsd } from "@/components/ViewUsd";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "@/lib/formatNumber";
import { labelled } from "../shared/factoryA11yProps";
import type { MixBatchRow } from "./MixBatchList";

interface AddToBatchPayload {
  batchId: number;
  supplierId: number;
  weightKg: string;
  costPerKg: string;
}

interface MutationLike<TVars> {
  isPending: boolean;
  mutate: (vars: TVars) => void;
}

export interface AddToBatchSource {
  supplierId: number;
  supplierName: string;
  costPerKg: string;
  remainingKg: string;
}

interface AddToBatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  addToBatchSource: AddToBatchSource | null;
  mixBatches: MixBatchRow[];
  addToBatchMutation: MutationLike<AddToBatchPayload>;
  wrapAdminAction: (action: () => void, title: string) => void;
}

export function AddToBatchDialog({
  open,
  onOpenChange,
  addToBatchSource,
  mixBatches,
  addToBatchMutation,
  wrapAdminAction,
}: AddToBatchDialogProps) {
  const [addToBatchTargetId, setAddToBatchTargetId] = useState("");
  const [addToBatchKg, setAddToBatchKg] = useState("");
  const [addToBatchCost, setAddToBatchCost] = useState("");
  if (!addToBatchSource) return null;

  const activeBatches =
    mixBatches?.filter((b) => b.status === "ACTIVE" || b.status === "OPEN" || b.status === "CARRY_FORWARD") ?? [];

  const handleSubmit = () => {
    addToBatchMutation.mutate({
      batchId: parseInt(addToBatchTargetId),
      supplierId: addToBatchSource.supplierId,
      weightKg: addToBatchKg,
      costPerKg: addToBatchCost,
    });
  };

  const canSubmit = !!addToBatchTargetId && !!addToBatchKg && !!addToBatchCost && !addToBatchMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add to Batch</DialogTitle>
          <DialogDescription>
            {`Stock from ${addToBatchSource.supplierName} — ${formatNumber(parseFloat(addToBatchSource.remainingKg))} kg free`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <TargetBatchSelect {...{ activeBatches, addToBatchTargetId, setAddToBatchTargetId }} />
          <div className="space-y-2">
            <Label>Weight to Add (kg)</Label>
            <NumericInput
              step="0.001"
              placeholder={`Max ${formatNumber(parseFloat(addToBatchSource.remainingKg))} kg`}
              value={addToBatchKg}
              onChange={(e) => setAddToBatchKg(e.target.value)}
              data-testid="input-add-to-batch-kg"
            />
          </div>
          <div className="space-y-2">
            <Label>Cost/kg (USD)</Label>
            <NumericInput
              step="0.0001"
              value={addToBatchCost}
              onChange={(e) => setAddToBatchCost(e.target.value)}
              {...labelled("Cost/kg (USD)", "input-add-to-batch-cost")}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={!canSubmit}
              onClick={() => wrapAdminAction(handleSubmit, "Add to Batch")}
              data-testid="button-confirm-add-to-batch"
            >
              {addToBatchMutation.isPending ? "Adding..." : "Add to Batch"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TargetBatchSelect({
  activeBatches,
  addToBatchTargetId,
  setAddToBatchTargetId,
}: {
  activeBatches: MixBatchRow[];
  addToBatchTargetId: string;
  setAddToBatchTargetId: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>Target Batch</Label>
      <Select value={addToBatchTargetId} onValueChange={setAddToBatchTargetId}>
        <SelectTrigger {...labelled("Target Batch", "select-add-to-batch-target")}>
          <SelectValue placeholder="Select batch..." />
        </SelectTrigger>
        <SelectContent>
          {activeBatches.map((b) => (
            <SelectItem key={b.id} value={b.id.toString()}>
              {b.name || b.batchCode} — {formatNumber(parseFloat(b.remainingKg))} kg @{" "}
              <ViewUsd value={b.costPerKg} precision={4} />
              /kg
            </SelectItem>
          ))}
          {activeBatches.length === 0 && (
            <SelectItem value="__none__" disabled>
              No active batches
            </SelectItem>
          )}
        </SelectContent>
      </Select>
    </div>
  );
}
