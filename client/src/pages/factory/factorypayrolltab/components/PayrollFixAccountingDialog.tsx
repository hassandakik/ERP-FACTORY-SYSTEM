// Extracted from ./PayrollPaymentDialogs.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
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
import type { FactoryPayrollState } from "../useFactoryPayroll";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factorypayrolltab/types";

export function PayrollFixAccountingDialog({
  fixAcctOpen,
  setFixAcctOpen,
  setFixAcctTargetId,
  cashAccounts,
  fixAcctCashId,
  setFixAcctCashId,
  fixAcctTargetId,
  fixAcctMutation,
}: {
  fixAcctOpen: boolean;
  setFixAcctOpen: Dispatch<SetStateAction<boolean>>;
  setFixAcctTargetId: Dispatch<SetStateAction<number | null>>;
  cashAccounts: CashAccount[] | undefined;
  fixAcctCashId: string;
  setFixAcctCashId: Dispatch<SetStateAction<string>>;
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
            <Wrench className="h-4 w-4 text-warning-soft-foreground" />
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
            <UnifiedAccountPicker
              options={(cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
              value={fixAcctCashId}
              onChange={setFixAcctCashId}
              placeholder="Select account"
              testId="select-fix-cash-account"
            />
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
