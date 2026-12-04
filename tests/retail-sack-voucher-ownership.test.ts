import { describe, expect, it } from "vitest";
import { isRetailSackVoucher, voucherMutationBlockReason, RETAIL_SACK_VOUCHER_LOCK_MESSAGE } from "../server/lib/migratedVoucherGuard";

describe("Retail sack voucher workflow ownership", () => {
  it.each(["RETAIL-SACK-1", "RETAIL-SACK-SUB-1", "RETAIL-SACK-OFF-99", "RETAIL-SACK-REV-1", "RETAIL-SACK-SUBREV-1"])(
    "blocks standalone mutation of %s", voucherNumber => {
      const voucher = { sourceModule: "Retail", voucherNumber };
      expect(isRetailSackVoucher(voucher)).toBe(true);
      expect(voucherMutationBlockReason(voucher)).toBe(RETAIL_SACK_VOUCHER_LOCK_MESSAGE);
    }
  );
  it.each(["RETAIL-SUP-1", "RETAIL-STK-TRANSFER-1", "RETAIL-SACK-UNKNOWN-1"])(
    "does not alter the existing mutation policy of %s", voucherNumber => {
      expect(isRetailSackVoucher({ sourceModule: "Retail", voucherNumber })).toBe(false);
    }
  );
  it("requires the originating Retail module", () => {
    expect(isRetailSackVoucher({ sourceModule: "Manual", voucherNumber: "RETAIL-SACK-1" })).toBe(false);
  });
});
