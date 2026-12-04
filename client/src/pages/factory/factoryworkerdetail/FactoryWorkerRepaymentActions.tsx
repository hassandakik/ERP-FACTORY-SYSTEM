// Extracted from ./FactoryWorkerAdvancesPanel.tsx
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type { useWorkerAdvanceRepayment } from "../factoryadvancestab/useWorkerAdvanceRepayment";

export function FactoryWorkerRepaymentActions({
  onClose,
  advanceDate,
  maxRepay,
  accountRequired,
  wrapAdminAction,
  repaymentMutation,
  repayAdvanceId,
  repayDate,
  repayAmount,
  repayCashAccountId,
  repayNotes,
}: {
  onClose: () => void;
  advanceDate: string;
  maxRepay: number;
  accountRequired: boolean;
  wrapAdminAction: (fn: () => void, label?: string) => void;
  repaymentMutation: ReturnType<typeof useWorkerAdvanceRepayment>;
  repayAdvanceId: number;
  repayDate: string;
  repayAmount: string;
  repayCashAccountId: string;
  repayNotes: string;
}) {
  const amount = Number(repayAmount);
  const valid =
    /^\d*\.?\d{0,2}$/.test(repayAmount) &&
    amount > 0 &&
    amount <= maxRepay &&
    Boolean(repayDate && repayDate >= advanceDate) &&
    (!accountRequired || Boolean(repayCashAccountId));
  const submitLabel = repayCashAccountId || accountRequired ? "Post Receipt" : "Record Repayment";
  return (
    <DialogFooter>
      <Button
        variant="outline"
        onClick={onClose}
        disabled={repaymentMutation.isPending}
        data-testid="button-cancel-repay"
      >
        Cancel
      </Button>
      <Button
        onClick={() =>
          wrapAdminAction(
            () =>
              repaymentMutation.mutate({
                advanceId: repayAdvanceId,
                repaymentDate: repayDate,
                amount: amount.toFixed(2),
                requireReceipt: accountRequired || Boolean(repayCashAccountId),
                cashAccountId: repayCashAccountId ? parseInt(repayCashAccountId) : undefined,
                notes: repayNotes || undefined,
              }),
            submitLabel
          )
        }
        disabled={!valid || repaymentMutation.isPending}
        data-testid="button-submit-repay"
      >
        {repaymentMutation.isPending ? "Saving..." : submitLabel}
      </Button>
    </DialogFooter>
  );
}
