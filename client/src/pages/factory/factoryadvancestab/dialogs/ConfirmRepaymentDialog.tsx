import { ViewUsd } from "@/components/ViewUsd";
/**
 * ConfirmRepaymentDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useAdvancesModel } from "../advances/useAdvancesModel";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export function ConfirmRepaymentDialog({
  cashAccounts,
  confirmRepay,
  repayByMonthForm,
  repayByMonthMutation,
  setConfirmRepay,
  setRepayingMonth,
}: {
  cashAccounts: AdvancesModel["cashAccounts"];
  confirmRepay: AdvancesModel["confirmRepay"];
  repayByMonthForm: AdvancesModel["repayByMonthForm"];
  repayByMonthMutation: AdvancesModel["repayByMonthMutation"];
  setConfirmRepay: AdvancesModel["setConfirmRepay"];
  setRepayingMonth: AdvancesModel["setRepayingMonth"];
}) {
  return (
    <Dialog
      open={!!confirmRepay}
      onOpenChange={(open) => {
        if (!open) setConfirmRepay(null);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Confirm Repayment — {confirmRepay?.monthLabel}</DialogTitle>
          <DialogDescription>
            Review the advances below. Clicking Confirm will mark all of them as fully paid and post the accounting
            entries.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1 text-sm">
          {/* Summary line */}
          <div className="flex justify-between items-center py-2 px-3 rounded-md bg-muted/40 font-medium">
            <span>Repayment date</span>
            <span className="font-mono">{repayByMonthForm.repaymentDate}</span>
          </div>
          <div className="flex justify-between items-center py-2 px-3 rounded-md bg-muted/40 font-medium">
            <span>Cash account</span>
            <span>
              {(cashAccounts || []).find((a) => String(a.id) === repayByMonthForm.cashAccountId)?.name ?? "—"}
            </span>
          </div>
        </div>

        <RepaymentAdvanceBreakdown confirmRepay={confirmRepay} />

        <DialogFooter className="gap-2 mt-2">
          <Button
            variant="outline"
            onClick={() => setConfirmRepay(null)}
            disabled={repayByMonthMutation.isPending}
            data-testid="button-confirm-repay-cancel"
          >
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (!confirmRepay) return;
              setRepayingMonth(confirmRepay.monthKey);
              setConfirmRepay(null);
              repayByMonthMutation.mutate(confirmRepay.monthKey);
            }}
            disabled={repayByMonthMutation.isPending}
            data-testid="button-confirm-repay-ok"
          >
            {repayByMonthMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                Processing...
              </>
            ) : (
              <ViewUsd prefix="Confirm — Pay " value={confirmRepay?.total ?? 0} />
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RepaymentAdvanceBreakdown({ confirmRepay }: Pick<AdvancesModel, "confirmRepay">) {
  return (
    <div className="border rounded-md overflow-hidden mt-2">
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-4 py-1 text-xs font-medium text-muted-foreground bg-muted/20">
        <span>Worker</span>
        <span className="text-end">Original</span>
        <span className="text-end">Will repay</span>
      </div>
      <div className="divide-y">
        {(confirmRepay?.items || []).map((adv) => (
          <div key={adv.id} className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-4 py-2 text-sm">
            <span className="font-medium">{adv.workerName}</span>
            <span className="font-mono text-end text-muted-foreground">
              <ViewUsd value={adv.amount} />
            </span>
            <span className="font-mono text-end font-semibold text-warning-soft-foreground">
              <ViewUsd value={adv.remainingBalance} />
            </span>
          </div>
        ))}
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-4 py-2 text-sm font-bold bg-muted/20">
          <span>Total</span>
          <span></span>
          <span className="font-mono text-end">
            <ViewUsd value={confirmRepay?.total ?? 0} />
          </span>
        </div>
      </div>
    </div>
  );
}
