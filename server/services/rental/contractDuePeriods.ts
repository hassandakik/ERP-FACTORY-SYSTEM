// Extracted from ./unifiedRentalAccountingService.ts
import { getDuePeriods, getRentalBillingDay, rentalBillingTerms } from "./rentalPeriodService";
import type { RentalContractRecord } from "./unifiedRentalAccountingServiceHelpers";

type ContractBillingFields = Pick<
  RentalContractRecord,
  "billing_policy" | "opening_proration" | "opening_amount" | "start_date"
>;

/** Billing terms snapshot plus the due periods up to `until` for one contract. */
export function contractDuePeriods(contract: ContractBillingFields, contractId: number, until: string) {
  const terms = rentalBillingTerms({
    billingPolicy: contract.billing_policy,
    openingProration: contract.opening_proration,
    openingAmount: contract.opening_amount,
    startDate: contract.start_date,
  });
  const billDay = getRentalBillingDay(contract.start_date, contractId, terms);
  const allDue =
    until < contract.start_date ? [] : getDuePeriods(contract.start_date, billDay, until, contractId, terms);
  return { terms, allDue };
}
