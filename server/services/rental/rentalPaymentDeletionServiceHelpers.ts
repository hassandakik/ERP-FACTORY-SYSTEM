// Extracted from ./rentalPaymentDeletionService.ts
import { type VoucherRetirementActor } from "../accounting/voucher-retirement/voucherRetirement";
import { legacyRentalPaymentVoucherSuffix, rentalPaymentVoucherSuffix } from "./rentalPostingIdentity";

export type RentalModule = "PROPERTIES" | "ERP" | "FACTORY";

export interface DeleteRentalPaymentInput {
  companyId: number;
  module: RentalModule;
  paymentId: number;
  /** Phase 21 (B): the user deleting the payment, recorded on the transfer legs' retirement audit. */
  actor?: VoucherRetirementActor | null;
}

export interface DeleteRentalPaymentResult {
  found: boolean;
  paymentGroupId: string | null;
  deletedPaymentIds: number[];
  deletedCount: number;
}

/** Must remain identical to rentalPaymentPostingService.hashGroupId. */
export function hashPaymentGroupId(groupId: string): bigint {
  let hash = 5381n;
  for (let index = 0; index < groupId.length; index += 1) {
    hash = ((hash << 5n) + hash + BigInt(groupId.charCodeAt(index))) & 0xffffffffffffffffn;
  }
  if (hash > 9223372036854775807n) hash -= 18446744073709551616n;
  return hash;
}

/** Resolve from the actual linked, posted payment voucher, not a guessed old suffix.
 * A scheduled cancellation must never retire another group's recognition journal.
 */
export function recognitionVoucherNumber(
  paymentDate: string,
  paymentGroupId: string,
  postedPaymentVoucherNumber: string
): string | null {
  const date = paymentDate.replace(/-/g, "");
  const suffixes = [rentalPaymentVoucherSuffix(paymentGroupId), legacyRentalPaymentVoucherSuffix(paymentGroupId)];
  for (const suffix of suffixes) {
    if (postedPaymentVoucherNumber === `RENT-${date}-${suffix}`) {
      return `ADV-REC-${date}-${suffix}`;
    }
  }
  return null;
}
