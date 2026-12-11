// Extracted from ./FactoryEmployeeDetail.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Loader2, TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { ViewUsd } from "@/components/ViewUsd";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { LedgerAccount } from "@/pages/factory/employee-detail/FactoryEmployeeDetailTypes";
import type { Employee } from "@/pages/factory/employee-detail/FactoryEmployeeDetailTypes";
import type { useFactoryEmployeeDetailState } from "./useFactoryEmployeeDetailState";

export function FactoryEmployeeWithdrawDialog({
  withdrawOpen,
  setWithdrawOpen,
  fullName,
  withdrawAmount,
  setWithdrawAmount,
  withdrawDate,
  setWithdrawDate,
  withdrawCashAccountId,
  setWithdrawCashAccountId,
  cashAccounts,
  withdrawNotes,
  setWithdrawNotes,
  employee,
  wrapAdminAction,
  withdrawMutation,
}: {
  withdrawOpen: boolean;
  setWithdrawOpen: Dispatch<SetStateAction<boolean>>;
  fullName: string;
  withdrawAmount: string;
  setWithdrawAmount: Dispatch<SetStateAction<string>>;
  withdrawDate: string;
  setWithdrawDate: Dispatch<SetStateAction<string>>;
  withdrawCashAccountId: string;
  setWithdrawCashAccountId: Dispatch<SetStateAction<string>>;
  cashAccounts: LedgerAccount[];
  withdrawNotes: string;
  setWithdrawNotes: Dispatch<SetStateAction<string>>;
  employee: Employee;
  wrapAdminAction: (fn: () => void, label?: string) => void;
  withdrawMutation: ReturnType<typeof useFactoryEmployeeDetailState>["withdrawMutation"];
}) {
  return (
    <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New Withdrawal for {fullName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Amount *</Label>
            <NumericInput
              min="0.01"
              step="0.01"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              placeholder="0.00"
              data-testid="input-withdraw-amount"
            />
          </div>
          <div className="space-y-1">
            <Label>Date *</Label>
            <Input
              type="date"
              value={withdrawDate}
              onChange={(e) => setWithdrawDate(e.target.value)}
              data-testid="input-withdraw-date"
            />
          </div>
          <div className="space-y-1">
            <Label>Cash Account *</Label>
            <UnifiedAccountPicker
              value={withdrawCashAccountId}
              onChange={setWithdrawCashAccountId}
              options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
              placeholder="Select cash account"
              testId="select-cash-account"
            />
          </div>
          <div className="space-y-1">
            <Label>Notes</Label>
            <Input
              value={withdrawNotes}
              onChange={(e) => setWithdrawNotes(e.target.value)}
              placeholder="Optional notes"
              data-testid="input-withdraw-notes"
            />
          </div>
          <div className="bg-muted/50 rounded-md p-3 text-sm space-y-1">
            <div className="font-medium text-xs text-muted-foreground mb-1">Accounting Entry</div>
            <div className="flex justify-between">
              <span>DR: Employee Account ({employee.code})</span>
              <span className="font-mono">
                <ViewUsd value={withdrawAmount || 0} />
              </span>
            </div>
            <div className="flex justify-between">
              <span>CR: Cash</span>
              <span className="font-mono">
                <ViewUsd value={withdrawAmount || 0} />
              </span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Note: Withdrawals are allowed even if they result in a negative balance.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setWithdrawOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => wrapAdminAction(() => withdrawMutation.mutate(), "Post Withdrawal")}
            disabled={withdrawMutation.isPending || !withdrawAmount || !withdrawCashAccountId}
            data-testid="button-confirm-withdraw"
          >
            {withdrawMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                Posting...
              </>
            ) : (
              <>
                <TrendingDown className="h-4 w-4 me-2" />
                Post Withdrawal
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
