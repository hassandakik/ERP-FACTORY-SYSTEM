// Extracted from ./DeductionsView.tsx
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FactoryWorker } from "@shared/schema";
import { useDeductionsViewState } from "./useDeductionsViewState";

export type DeductionState = ReturnType<typeof useDeductionsViewState>;

export function AddDeductionDialog({
  addOpen,
  setAddOpen,
  form,
  setForm,
  workers,
  createMutation,
}: Pick<DeductionState, "addOpen" | "setAddOpen" | "form" | "setForm" | "workers" | "createMutation">) {
  return (
    <Dialog open={addOpen} onOpenChange={setAddOpen}>
      <DialogContent data-testid="dialog-add-deduction">
        <DialogHeader>
          <DialogTitle>Add Worker Deduction</DialogTitle>
          <DialogDescription>
            This deduction will be applied when payroll is next generated for this worker.
          </DialogDescription>
        </DialogHeader>
        <DeductionFormFields {...{ form, setForm, workers }} />
        <DialogFooter>
          <Button variant="outline" onClick={() => setAddOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => createMutation.mutate()}
            disabled={!form.workerId || !form.amount || !form.deductionDate || createMutation.isPending}
            data-testid="button-submit-deduction"
          >
            {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin me-2" />}
            Save Deduction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeductionFormFields({ form, setForm, workers }: Pick<DeductionState, "form" | "setForm" | "workers">) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>Worker</Label>
        <Select value={form.workerId} onValueChange={(v) => setForm((f) => ({ ...f, workerId: v }))}>
          <SelectTrigger data-testid="select-deduction-worker">
            <SelectValue placeholder="Select worker" />
          </SelectTrigger>
          <SelectContent>
            {(workers as FactoryWorker[])
              .filter((w) => w.active)
              .map((w) => (
                <SelectItem key={w.id} value={String(w.id)}>
                  {w.fullName}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Amount</Label>
          <NumericInput
            step="0.01"
            min="0.01"
            value={form.amount}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            placeholder="0.00"
            data-testid="input-deduction-amount"
          />
        </div>
        <div className="space-y-1">
          <Label>Date</Label>
          <Input
            type="date"
            value={form.deductionDate}
            onChange={(e) => setForm((f) => ({ ...f, deductionDate: e.target.value }))}
            data-testid="input-deduction-date"
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label>Reason (optional)</Label>
        <Input
          value={form.reason}
          onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
          placeholder="e.g. Uniform, equipment damage…"
          data-testid="input-deduction-reason"
        />
      </div>
    </div>
  );
}
