// Extracted from ./PayrollPaymentDialogs.tsx
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";

export function PayrollRepairLedgerDialog({
  repairOpen,
  setRepairOpen,
  repairResult,
  repairMutation,
}: {
  repairOpen: boolean;
  setRepairOpen: Dispatch<SetStateAction<boolean>>;
  repairResult: { deletedPayrollVouchers: number; deletedAdvanceVouchers: number; total: number } | null;
  repairMutation: UseMutationResult<
    { deletedPayrollVouchers: number; deletedAdvanceVouchers: number; total: number; message: string },
    Error,
    void,
    unknown
  >;
}) {
  return (
    <Dialog
      open={repairOpen}
      onOpenChange={(open) => {
        if (!open) setRepairOpen(false);
      }}
    >
      <DialogContent data-testid="dialog-repair-ledger">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />
            Repair Ledger
          </DialogTitle>
          <DialogDescription>
            This scans for payment vouchers that were left behind when payrolls were undone or advances were deleted —
            the ones making your cash account balance incorrect. It will permanently remove them from the ledger.
          </DialogDescription>
        </DialogHeader>

        {repairResult && (
          <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-1">
            <p className="font-medium text-foreground">Repair complete</p>
            <p className="text-muted-foreground">
              Payroll payment vouchers removed:{" "}
              <span className="font-semibold text-foreground">{repairResult.deletedPayrollVouchers}</span>
            </p>
            <p className="text-muted-foreground">
              Advance payment vouchers removed:{" "}
              <span className="font-semibold text-foreground">{repairResult.deletedAdvanceVouchers}</span>
            </p>
            <p className="text-muted-foreground">
              Total removed: <span className="font-semibold text-foreground">{repairResult.total}</span>
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setRepairOpen(false)}>
            {repairResult ? "Close" : "Cancel"}
          </Button>
          {!repairResult && (
            <Button
              onClick={() => repairMutation.mutate()}
              disabled={repairMutation.isPending}
              data-testid="button-confirm-repair"
            >
              {repairMutation.isPending ? "Scanning & repairing..." : "Run Repair"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
