// Extracted from ./ProductionTargetBonusPaymentsPanelView.tsx
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fmtAmount, type PaymentRow } from "./ProductionTargetBonusPaymentsPanelTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";

export function ProductionTargetBonusPaymentsPanelSection2({
  reverseRow,
  setReverseRow,
  reversalDate,
  setReversalDate,
  reversalReason,
  setReversalReason,
  reverseMutation,
}: {
  reverseRow: PaymentRow | null;
  setReverseRow: Dispatch<SetStateAction<PaymentRow | null>>;
  reversalDate: string;
  setReversalDate: Dispatch<SetStateAction<string>>;
  reversalReason: string;
  setReversalReason: Dispatch<SetStateAction<string>>;
  reverseMutation: UseMutationResult<unknown, Error, void, unknown>;
}) {
  return (
    <Dialog
      open={reverseRow != null}
      onOpenChange={(open) => {
        if (!open) setReverseRow(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reverse posted bonus</DialogTitle>
          <DialogDescription>
            This creates a reversing Receipt voucher; the original payment stays in history. The same bonus cannot be
            paid a second time automatically.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">
          {reverseRow?.workerName} · {reverseRow?.date} · {fmtAmount(reverseRow?.approvedAmount ?? "0")}
        </p>
        <label className="space-y-1 text-sm">
          Reversal date
          <Input type="date" value={reversalDate} onChange={(event) => setReversalDate(event.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          Reason (required)
          <Input
            value={reversalReason}
            onChange={(event) => setReversalReason(event.target.value)}
            maxLength={400}
            placeholder="Explain why this payment is being reversed"
          />
        </label>
        <DialogFooter>
          <Button variant="outline" disabled={reverseMutation.isPending} onClick={() => setReverseRow(null)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={reverseMutation.isPending || !reversalReason.trim() || !reversalDate}
            onClick={() => reverseMutation.mutate()}
          >
            {reverseMutation.isPending ? "Reversing..." : "Confirm Reversal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
