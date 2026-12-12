/** The legacy exact-reversal key is persisted; never change its representation. */
export const EXACT_VOUCHER_REVERSAL_SOURCE = "voucher-reversal";

export function exactVoucherReversalKey(companyId: number, originalVoucherId: number): string {
  return `${EXACT_VOUCHER_REVERSAL_SOURCE}:${companyId}:${originalVoucherId}`;
}
