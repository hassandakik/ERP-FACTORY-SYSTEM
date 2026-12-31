import { companyHasRule } from "../company-rules/companyRuleRegistry";
import { COMPANY } from "@shared/knownCompanies";
import type { propertyPayments } from "@shared/schema";
import Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import { type RentalModule } from "../../routes/rental/shared";
import { HADI_UNLINK_CONTRACT_IDS } from "./hadiRentalUnlinkPolicy";
import { appendRentalTenantName } from "./rentalVoucherTenantDescription";
import { type RentalContractRef, type RentalPostingError } from "./rentalPaymentPostingServiceTypes";
import { isRentRecognitionHeld } from "./rentRecognitionHold";

export function describePaymentPeriod(
  allocs: { forYear: number; forMonth: number; chunk: string; ledgerRowId: number | null }[],
  unitLabel: string,
  module: RentalModule,
  contract: RentalContractRef
) {
  const monthSpan =
    allocs.length > 1
      ? `${String(allocs[0].forMonth).padStart(2, "0")}/${allocs[0].forYear}–${String(allocs[allocs.length - 1].forMonth).padStart(2, "0")}/${allocs[allocs.length - 1].forYear}`
      : `${String(allocs[0].forMonth).padStart(2, "0")}/${allocs[0].forYear}`;
  const baseNarration = `Rent paid - ${unitLabel} - ${monthSpan}`;
  const narration =
    module === "PROPERTIES"
      ? (appendRentalTenantName(baseNarration, contract.tenantName) ?? baseNarration)
      : baseNarration;
  return narration;
}

export function calculateMonthBalance(
  locked: { id: number; year: number; month: number; expected_amount: string },
  contract: RentalContractRef,
  paidByMonth: Map<number, Decimal>
) {
  const expected = toMoney(locked.expected_amount).gt(0)
    ? toMoney(locked.expected_amount)
    : toMoney(contract.rentalAmount);
  const prior = paidByMonth.get(locked.id) ?? new Decimal(0);
  return { expected, prior };
}

export function validateSelectedMonths(monthIds: number[]) {
  if (new Set(monthIds).size !== monthIds.length) {
    const error: RentalPostingError = new Error("RENTAL_SCHEDULED_PAYMENT_DUPLICATE_MONTH");
    error.status = 409;
    throw error;
  }
}

export function isSharedReceipt(
  isSharedPayment: boolean,
  companyId: number,
  contractCompanyId: number,
  contract: RentalContractRef
) {
  return (
    isSharedPayment &&
    companyHasRule(companyId, "linked_shop_rent") &&
    contractCompanyId === COMPANY.HASSAN_PROPERTIES &&
    HADI_UNLINK_CONTRACT_IDS.some((id) => id === contract.id)
  );
}

export function checkScheduledAllocations(
  groupRows: (typeof propertyPayments.$inferSelect)[],
  lockedById: Map<number, { id: number; year: number; month: number; expected_amount: string }>,
  contract: RentalContractRef,
  paidByMonth: Map<number, ReturnType<typeof toMoney>>
) {
  for (const row of groupRows) {
    const locked = lockedById.get(row.ledgerRowId as number);
    if (!locked || locked.year !== row.forYear || locked.month !== row.forMonth) {
      const error: RentalPostingError = new Error("RENTAL_SCHEDULED_PAYMENT_MONTH_CHANGED");
      error.status = 409;
      throw error;
    }
    const { expected, prior } = calculateMonthBalance(locked, contract, paidByMonth);
    if (prior.plus(toMoney(row.amount)).gt(expected.plus("0.005"))) {
      const error: RentalPostingError = new Error("RENTAL_SCHEDULED_PAYMENT_ALLOCATION_STALE");
      error.status = 409;
      throw error;
    }
  }
}

export function requireUnrecognizedMonth(
  lr: {
    notes: string | null;
    accrual_voucher_id: number | null;
    used_prepaid_account: boolean;
    used_advance_account: boolean;
    paid_amount: string;
    expected_amount: string;
  },
  chunk: Decimal
) {
  const review =
    isRentRecognitionHeld(lr.notes) ||
    lr.accrual_voucher_id !== null ||
    lr.used_prepaid_account ||
    lr.used_advance_account ||
    toMoney(lr.paid_amount).gt("0.005") ||
    toMoney(lr.expected_amount).lt(chunk);
  if (review) {
    const error: RentalPostingError = new Error(
      "RENTAL_MONTH_RECOGNITION_REQUIRES_REVIEW: cannot settle or re-accrue this existing month until its posted voucher is reconciled"
    );
    error.status = 409;
    throw error;
  }
}
