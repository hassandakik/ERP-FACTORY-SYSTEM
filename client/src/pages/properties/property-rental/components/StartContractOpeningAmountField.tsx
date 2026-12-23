/**
 * Agreed opening (first-period) amount for a new lease. Left blank, the
 * server prorates the opening period by calendar days.
 */
import type { Dispatch, SetStateAction } from "react";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";

export function StartContractOpeningAmountField<T extends { openingAmount: string }>({
  testIdPrefix,
  form,
  setForm,
}: {
  testIdPrefix: string;
  form: T;
  setForm: Dispatch<SetStateAction<T>>;
}) {
  return (
    <div>
      <Label htmlFor={`${testIdPrefix}-opening-amount`}>Agreed Opening Amount</Label>
      <NumericInput
        id={`${testIdPrefix}-opening-amount`}
        min="0"
        step="0.01"
        value={form.openingAmount}
        onChange={(e) => setForm((f) => ({ ...f, openingAmount: e.target.value }))}
        placeholder="Leave blank to prorate"
        data-testid={`input-${testIdPrefix}-opening-amount`}
      />
      <p className="text-xs text-muted-foreground mt-1">
        For calendar-month leases, enter the exact agreed first-period charge; otherwise it is prorated by calendar
        days.
      </p>
    </div>
  );
}
