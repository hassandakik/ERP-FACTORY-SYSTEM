// Extracted from ./PayrollPaymentDialogs.tsx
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import type { CashAccount } from "@/pages/factory/factorypayrolltab/types";

export function PayrollPaymentDialogsSection2({
  payOpen,
  setPayOpen,
  setPayTargetId,
  payPaymentDate,
  setPayPaymentDate,
  payCashAccountId,
  setPayCashAccountId,
  cashAccounts,
  payTargetId,
  markPaidMutation,
}: {
  payOpen: boolean;
  setPayOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPayTargetId: React.Dispatch<React.SetStateAction<number | null>>;
  payPaymentDate: string;
  setPayPaymentDate: React.Dispatch<React.SetStateAction<string>>;
  payCashAccountId: string;
  setPayCashAccountId: React.Dispatch<React.SetStateAction<string>>;
  cashAccounts: CashAccount[] | undefined;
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
        <DialogHeader>
          <DialogTitle>Pay Worker</DialogTitle>
          <DialogDescription>
            Select the payment date and cash or bank account. This will settle the payroll liability.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">Payment Date</Label>
            <Input
              type="date"
              value={payPaymentDate}
              onChange={(e) => setPayPaymentDate(e.target.value)}
              data-testid="input-pay-payment-date"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Cash / Bank Account</Label>
            <Select value={payCashAccountId} onValueChange={setPayCashAccountId}>
              <SelectTrigger data-testid="select-pay-cash-account">
                <SelectValue placeholder="Select account" />
              </SelectTrigger>
              <SelectContent>
                {cashAccounts?.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.name} ({a.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
