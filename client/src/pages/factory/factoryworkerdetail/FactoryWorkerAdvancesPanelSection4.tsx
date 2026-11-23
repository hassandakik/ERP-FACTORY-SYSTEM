// Extracted from ./FactoryWorkerAdvancesPanel.tsx
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useFactoryWorkerAdvancesPanelState } from "./useFactoryWorkerAdvancesPanelState";

export function FactoryWorkerAdvancesPanelSection4({
  setRepayAdvanceId,
  wrapAdminAction,
  repaymentMutation,
  repayAdvanceId,
  repayDate,
  repayAmount,
  repayCashAccountId,
  repayNotes,
}: {
  setRepayAdvanceId: Dispatch<SetStateAction<number | null>>;
  wrapAdminAction: (fn: () => void, label?: string) => void;
  repaymentMutation: ReturnType<typeof useFactoryWorkerAdvancesPanelState>["repaymentMutation"];
  repayAdvanceId: number;
  repayDate: string;
  repayAmount: string;
  repayCashAccountId: string;
  repayNotes: string;
}) {
  return (
    <DialogFooter>
      <Button variant="outline" onClick={() => setRepayAdvanceId(null)} data-testid="button-cancel-repay">
        Cancel
      </Button>
      <Button
        onClick={() =>
          wrapAdminAction(
            () =>
              repaymentMutation.mutate({
                advanceId: repayAdvanceId,
                repaymentDate: repayDate,
                amount: repayAmount,
                cashAccountId: repayCashAccountId ? parseInt(repayCashAccountId) : undefined,
                notes: repayNotes || undefined,
              }),
            "Record Repayment"
          )
        }
        disabled={!repayAmount || parseFloat(repayAmount) <= 0 || repaymentMutation.isPending}
        data-testid="button-submit-repay"
      >
        {repaymentMutation.isPending ? "Saving..." : "Record Repayment"}
      </Button>
    </DialogFooter>
  );
}
