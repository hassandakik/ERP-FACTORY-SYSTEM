import { describe, expect, it } from "vitest";
import { isVoucherMutationBlocked, voucherLockLabel } from "@/lib/migratedVoucherGuard";

describe("sack posting locks", () => {
  it.each([
    ["retail", "RETAIL-SACK-17"],
    ["Retail", "RETAIL-SACK-OFF-17"],
    ["RETAIL", "RETAIL-SACK-CASH-FR-17"],
    ["factory", "FDSACK-CR-12-17"],
  ])("locks %s journal %s and explains where to correct it", (sourceModule, voucherNumber) => {
    const voucher = { sourceModule, voucherNumber };
    expect(isVoucherMutationBlocked(voucher)).toBe(true);
    expect(voucherLockLabel(voucher)).toBe("Sack Management posting");
  });

  it.each([
    { sourceModule: "factory", voucherNumber: "RETAIL-SACK-17" },
    { sourceModule: "retail", voucherNumber: "FDSACK-CR-12-17" },
    { sourceModule: "factory", voucherNumber: null },
    { sourceModule: "retail" },
    { voucherNumber: "RETAIL-SACK-17" },
  ])("keeps an unrelated or incomplete journal editable", (voucher) => {
    expect(isVoucherMutationBlocked(voucher)).toBe(false);
    expect(voucherLockLabel(voucher)).toBeNull();
  });
});
