// Extracted from ./PayrollPaymentDialogs.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factorypayrolltab/types";

export function PayrollPayWorkerDialog({
  payOpen,
  setPayOpen,
  setPayTargetId,
  payPaymentDate,
  setPayPaymentDate,
  cashAccounts,
  payCashAccountId,
  setPayCashAccountId,
  payTargetId,
  markPaidMutation,
}: {
  payOpen: boolean;
  setPayOpen: Dispatch<SetStateAction<boolean>>;
  setPayTargetId: Dispatch<SetStateAction<number | null>>;
  payPaymentDate: string;
  setPayPaymentDate: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[] | undefined;
  payCashAccountId: string;
  setPayCashAccountId: Dispatch<SetStateAction<string>>;
  payTargetId: number | null;
  markPaidMutation: { payroll: FactoryPayrollState }["payroll"]["markPaidMutation"];
}) {
  return (
    <Dialog
      open={payOpen}
      onOpenChange={(open) => {
        if (!open) {
          setPayOpen(false);
          setPayTargetId(null);
        }
      }}
    >
      <DialogContent data-testid="dialog-mark-paid">
        <PayWorkerHeader />
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="input-pay-payment-date">
              Payment Date
            </Label>
            <Input
              id="input-pay-payment-date"
              type="date"
              value={payPaymentDate}
              onChange={(e) => setPayPaymentDate(e.target.value)}
              data-testid="input-pay-payment-date"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Cash / Bank Account</Label>
            <UnifiedAccountPicker
              options={(cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
              value={payCashAccountId}
              onChange={setPayCashAccountId}
              placeholder="Select account"
              testId="select-pay-cash-account"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPayOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() =>
              payTargetId &&
              markPaidMutation.mutate({ id: payTargetId, cashId: payCashAccountId, paymentDate: payPaymentDate })
            }
            disabled={markPaidMutation.isPending || !payPaymentDate}
            data-testid="button-confirm-pay"
          >
            {markPaidMutation.isPending ? "Saving..." : "Confirm Payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayWorkerHeader() {
  return (
    <DialogHeader>
      <DialogTitle>Pay Worker</DialogTitle>
      <DialogDescription>
        Select the payment date and cash or bank account. This will settle the payroll liability.
      </DialogDescription>
    </DialogHeader>
  );
}
