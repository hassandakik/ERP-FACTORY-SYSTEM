// Extracted from ./PayrollPaymentDialogs.tsx
import { Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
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

export function PayrollPaymentDialogsSection3({
  fixAcctOpen,
  setFixAcctOpen,
  setFixAcctTargetId,
  fixAcctCashId,
  setFixAcctCashId,
  cashAccounts,
  fixAcctTargetId,
  fixAcctMutation,
}: {
  fixAcctOpen: boolean;
  setFixAcctOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setFixAcctTargetId: React.Dispatch<React.SetStateAction<number | null>>;
  fixAcctCashId: string;
  setFixAcctCashId: React.Dispatch<React.SetStateAction<string>>;
  cashAccounts: CashAccount[] | undefined;
  fixAcctTargetId: number | null;
  fixAcctMutation: { payroll: FactoryPayrollState }["payroll"]["fixAcctMutation"];
}) {
  return (
    <Dialog
      open={fixAcctOpen}
      onOpenChange={(open) => {
        if (!open) {
          setFixAcctOpen(false);
          setFixAcctTargetId(null);
        }
      }}
    >
      <DialogContent className="max-w-sm" data-testid="dialog-fix-accounting">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-amber-500" />
            Generate Accounting Entry
          </DialogTitle>
          <DialogDescription>
            This payroll was marked paid without recording a cash account. Select which account the money came from to
            generate the missing payment voucher.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">Cash / Bank Account</Label>
            <Select value={fixAcctCashId} onValueChange={setFixAcctCashId}>
              <SelectTrigger data-testid="select-fix-cash-account">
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
          <Button variant="outline" onClick={() => setFixAcctOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => fixAcctTargetId && fixAcctMutation.mutate({ id: fixAcctTargetId, cashId: fixAcctCashId })}
            disabled={fixAcctMutation.isPending || !fixAcctCashId}
            data-testid="button-confirm-fix-acct"
          >
            {fixAcctMutation.isPending ? "Generating..." : "Generate Entry"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
