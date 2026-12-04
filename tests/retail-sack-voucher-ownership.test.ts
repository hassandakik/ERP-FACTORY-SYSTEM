import { describe, expect, it } from "vitest";
import {
  isRetailSackVoucher,
  voucherMutationBlockReason,
  RETAIL_SACK_VOUCHER_LOCK_MESSAGE,
} from "../server/lib/migratedVoucherGuard";

import { isVoucherMutationBlocked } from "../client/src/lib/migratedVoucherGuard";

describe("Retail sack voucher workflow ownership", () => {
  it.each([
    "RETAIL-SACK-1",
    "RETAIL-SACK-SUB-1",
    "RETAIL-SACK-OFF-99",
    "RETAIL-SACK-REV-1",
    "RETAIL-SACK-SUBREV-1",
    "RETAIL-SACK-OFFREV-1",
    "RETAIL-SACK-CUSTODY-19",
    "RETAIL-SACK-LOSS-13",
    "RETAIL-SACK-CASH-F-9",
    "RETAIL-SACK-CASH-R-9",
    "RETAIL-SACK-CASH-FR-9",
    "RETAIL-SACK-CASH-RR-9",
  ])("blocks standalone mutation of %s", (voucherNumber) => {
    const voucher = { sourceModule: "Retail", voucherNumber };
    expect(isRetailSackVoucher(voucher)).toBe(true);
    expect(isVoucherMutationBlocked(voucher)).toBe(true);
    expect(voucherMutationBlockReason(voucher)).toBe(
      RETAIL_SACK_VOUCHER_LOCK_MESSAGE,
    );
  });
  it.each(["RETAIL-SUP-1", "RETAIL-STK-TRANSFER-1", "RETAIL-SACK-UNKNOWN-1"])(
    "does not alter the existing mutation policy of %s",
    (voucherNumber) => {
      expect(
        isRetailSackVoucher({ sourceModule: "Retail", voucherNumber }),
      ).toBe(false);
    },
  );
  it("locks a finalized truck credit in the Daybook and on the server", () => {
    const credit = { sourceModule: "FACTORY", voucherNumber: "FDSACK-CR-23-1" };
    expect(isRetailSackVoucher(credit)).toBe(true);
    expect(isVoucherMutationBlocked(credit)).toBe(true);
    expect(
      isVoucherMutationBlocked({ ...credit, sourceModule: "Manual" }),
    ).toBe(false);
  });
  it("requires the originating Retail module", () => {
    expect(
      isRetailSackVoucher({
        sourceModule: "Manual",
        voucherNumber: "RETAIL-SACK-1",
      }),
    ).toBe(false);
  });
});
