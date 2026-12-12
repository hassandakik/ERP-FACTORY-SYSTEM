// Extracted from ./FactoryWorkerAdvancesPanel.tsx
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factoryworkerdetail/types";

export function FactoryWorkerRepaymentFields({
  repayDate,
  setRepayDate,
  maxRepay,
  repayAmount,
  setRepayAmount,
  repayCashAccountId,
  setRepayCashAccountId,
  accountRequired,
  advanceDate,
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
  accountRequired: boolean;
  advanceDate: string;
  repayNotes: string;
  setRepayNotes: Dispatch<SetStateAction<string>>;
}) {
  const { selectedCompany } = useCompany();
  const { data: cashAccounts, isError } = useQuery<CashAccount[]>({
    queryKey: companyQueryKey("/api/factory/cash-accounts?advanceReceipt=true", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  return (
    <div className="space-y-4 py-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="advance-repayment-date">Date</Label>
          <Input
            id="advance-repayment-date"
            type="date"
            min={advanceDate}
            value={repayDate}
            onChange={(e) => setRepayDate(e.target.value)}
            data-testid="input-repay-date"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="advance-repayment-amount">Amount received (USD)</Label>
          <NumericInput
            id="advance-repayment-amount"
            min="0.01"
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
        <Label>Receiving cash or bank account{!accountRequired && " (optional)"}</Label>
        <UnifiedAccountPicker
          value={repayCashAccountId}
          onChange={setRepayCashAccountId}
          options={(cashAccounts || []).map((account) => ({
            value: String(account.id),
            name: account.name,
          }))}
          placeholder="Select cash or bank account"
          testId="select-repay-cash-account"
        />
        {isError && <p className="text-sm text-destructive">Could not load receiving accounts.</p>}
        {cashAccounts?.length === 0 && (
          <p className="text-sm text-muted-foreground">No cash or bank accounts are available.</p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="advance-repayment-notes">Notes</Label>
        <Input
          id="advance-repayment-notes"
          placeholder="Optional notes"
          value={repayNotes}
          onChange={(e) => setRepayNotes(e.target.value)}
          data-testid="input-repay-notes"
        />
      </div>
    </div>
  );
}
