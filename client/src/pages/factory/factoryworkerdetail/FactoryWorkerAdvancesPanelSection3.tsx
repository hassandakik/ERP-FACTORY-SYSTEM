// Extracted from ./FactoryWorkerAdvancesPanel.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factoryworkerdetail/types";

export function FactoryWorkerAdvancesPanelSection3({
  repayDate,
  setRepayDate,
  maxRepay,
  repayAmount,
  setRepayAmount,
  repayCashAccountId,
  setRepayCashAccountId,
  cashAccounts,
  repayNotes,
  setRepayNotes,
}: {
  repayDate: string;
  setRepayDate: Dispatch<SetStateAction<string>>;
  maxRepay: number;
  repayAmount: string;
  setRepayAmount: Dispatch<SetStateAction<string>>;
  repayCashAccountId: string;
  setRepayCashAccountId: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[] | undefined;
  repayNotes: string;
  setRepayNotes: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="space-y-4 py-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Date</Label>
          <Input
            type="date"
            value={repayDate}
            onChange={(e) => setRepayDate(e.target.value)}
            data-testid="input-repay-date"
          />
        </div>
        <div className="space-y-2">
          <Label>Amount ($)</Label>
          <Input
            type="number"
            min="0"
            max={maxRepay}
            step="0.01"
            placeholder={`Max ${maxRepay.toFixed(2)}`}
            value={repayAmount}
            onChange={(e) => setRepayAmount(e.target.value)}
            data-testid="input-repay-amount"
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label>Cash Account (receives repayment)</Label>
        <UnifiedAccountPicker
          value={repayCashAccountId}
          onChange={setRepayCashAccountId}
          options={(cashAccounts || []).map((account) => ({
            value: String(account.id),
            name: account.name,
          }))}
          placeholder="Select cash account"
          testId="select-repay-cash-account"
        />
      </div>
      <div className="space-y-2">
        <Label>Notes</Label>
        <Input
          placeholder="Optional notes"
          value={repayNotes}
          onChange={(e) => setRepayNotes(e.target.value)}
          data-testid="input-repay-notes"
        />
      </div>
    </div>
  );
}
