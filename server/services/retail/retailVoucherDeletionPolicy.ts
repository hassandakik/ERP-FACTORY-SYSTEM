import type { Voucher } from "@shared/schema";

type VoucherHeader = Pick<Voucher, "voucherType" | "voucherNumber" | "sourceModule" | "postedByEngine" | "optional">;

/** Only sources with an implemented, atomic stock/payment reversal may pass
 * the Retail manual voucher boundary's DELETE exception. */
export function isRetailReversibleVoucher(voucher: VoucherHeader): boolean {
  return voucher.voucherType === "Journal" && voucher.sourceModule === "Retail" &&
    voucher.postedByEngine === true && !voucher.optional &&
    /^(?:RETAIL-SALE-\d+|RETAIL-STK-PRODUCT-.+?)(?:~DEL\d+)?$/.test(voucher.voucherNumber);
}
