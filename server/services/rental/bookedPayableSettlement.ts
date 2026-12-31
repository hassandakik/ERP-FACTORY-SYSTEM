// Extracted from ./rentalPaymentPostingServicePostGroupCore.ts
import { companyHasRule } from "../company-rules/companyRuleRegistry";
import { type RentalModule } from "../../routes/rental/shared";
import {
  getRentalBillingDay,
  getRentalPeriodDueDate,
  isRentalPeriodDue,
  isKitweCalendarMonthContract,
  rentalBillingTerms,
} from "./rentalPeriodService";
import { factoryRentPostingPeriods } from "./shared/factoryRentPostingPeriods";
import type { RentalContractRef } from "./rentalPaymentPostingServiceTypes";
import { type BookedRentPayableSettlement } from "./shopRentPaymentGroupPosting";

// ── Billing-term helpers ──────────────────────────────────────────────────────

type ContractBillingTerms = ReturnType<typeof rentalBillingTerms>;
type ShopPaymentAlloc = { forYear: number; forMonth: number };

/** Contract billing terms snapshot and the billing day used to classify due months. */
export function shopBillingSchedule(contract: RentalContractRef | null | undefined) {
  const terms = contract ? rentalBillingTerms(contract) : undefined;
  const billingDay = contract ? getRentalBillingDay(contract.startDate as string, contract.id, terms) : 1;
  return { terms, billingDay };
}

/** Company 19 / contract 52 (Kitwe) legacy calendar-month contract. */
export function isKitweCalendarContract(companyId: number, contractId: number): boolean {
  return (
    companyHasRule(companyId, "kitwe_calendar_rent") && contractId === 52 && isKitweCalendarMonthContract(contractId)
  );
}

/**
 * Non-USD ERP calendar-month rent settles accrued payable at each month's
 * booked rate; returns the (initially empty) allocation collector and its scope.
 */
export function bookedPayableSettlement(args: {
  companyId: number;
  mod: RentalModule;
  currency: string;
  contract: RentalContractRef;
  terms: ContractBillingTerms | undefined;
}): BookedRentPayableSettlement | undefined {
  const { companyId, mod, currency, contract, terms } = args;
  const usesBookedPayable =
    mod === "ERP" &&
    currency !== "USD" &&
    (terms?.billingPolicy === "CALENDAR_MONTH" || isKitweCalendarContract(companyId, contract.id));
  return usesBookedPayable ? { allocations: [], scope: { companyId, contractId: contract.id, currency } } : undefined;
}

export function allocationDueDate(
  alloc: ShopPaymentAlloc,
  billingDay: number,
  contract: RentalContractRef | null | undefined,
  terms: ContractBillingTerms | undefined
): string {
  return getRentalPeriodDueDate(alloc.forYear, alloc.forMonth, billingDay, contract?.id, terms);
}

export function isAllocationDue(
  alloc: ShopPaymentAlloc,
  billingDay: number,
  paymentDate: string,
  contract: RentalContractRef | null | undefined,
  terms: ContractBillingTerms | undefined
): boolean {
  return contract
    ? allocationDueDate(alloc, billingDay, contract, terms) <= paymentDate
    : isRentalPeriodDue(alloc.forYear, alloc.forMonth, billingDay, paymentDate);
}

export function prepaidRecognitionVoucherDate(alloc: ShopPaymentAlloc, mod: string, paymentDate: string): string {
  return factoryRentPostingPeriods([{ year: alloc.forYear, month: alloc.forMonth }], mod, paymentDate)[0].voucherDate;
}
