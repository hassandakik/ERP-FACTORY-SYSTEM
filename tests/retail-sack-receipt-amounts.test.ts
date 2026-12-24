import { describe, expect, it } from "vitest";
import { receiptAmounts } from "../server/services/retail/retail-sack-custody/receiptAmounts";
import { pendingSackReceiptSchema } from "../server/services/retail/retail-sack-custody/pendingSackStoredMetadata";

const receipt = (change: Record<string, unknown> = {}) =>
  pendingSackReceiptSchema.parse({
    idempotencyKey: "sack-receipt-1",
    supplierId: 1,
    locationId: 2,
    sackReference: "S-1",
    invoiceReference: "INV-1",
    invoiceDate: "2026-06-01",
    totalCost: "100",
    ...change,
  });

describe("pending sack receipt amounts", () => {
  it("books a dollar invoice one to one", () => {
    expect(receiptAmounts(receipt())).toMatchObject({
      currency: "USD",
      rateString: "1.000000",
      totalCost: "100.000000",
      baseTotal: "100.000000",
      debit: { baseDebitAmount: "100.000000", baseCreditAmount: "0.000000" },
      credit: { baseDebitAmount: "0.000000", baseCreditAmount: "100.000000" },
    });
  });
  it("converts a foreign invoice at currency units per dollar", () => {
    const result = receiptAmounts(receipt({ currency: "eur", exchangeRate: "0.8" }));
    expect(result).toMatchObject({ currency: "EUR", rateString: "0.800000", baseTotal: "125.000000" });
    expect(result.fingerprint).toBe(receiptAmounts(receipt({ currency: "EUR", exchangeRate: 0.8 })).fingerprint);
    expect(result.fingerprint).not.toBe(receiptAmounts(receipt()).fingerprint);
  });
  it("posts nothing for a sack without a cost", () => {
    expect(receiptAmounts(receipt({ totalCost: "0" }))).toMatchObject({
      debit: null,
      credit: null,
      baseTotal: "0.000000",
    });
  });
  it.each([
    ["a date that does not exist", { invoiceDate: "2026-02-30" }, "Invalid invoice date"],
    ["a month that does not exist", { invoiceDate: "2026-13-01" }, "Invalid invoice date"],
    ["a foreign invoice without a rate", { currency: "EUR" }, "currency units per USD"],
    ["a rate that rounds to zero", { currency: "EUR", exchangeRate: "0.0000001" }, "Unsupported sack exchange rate"],
    ["a rate beyond storage", { currency: "EUR", exchangeRate: "100000000000000" }, "Unsupported sack exchange rate"],
    [
      "a value beyond the ledger",
      { currency: "EUR", exchangeRate: "0.001", totalCost: "99999999999999" },
      "exceeds supported",
    ],
    ["a value below one cent", { totalCost: "0.004" }, "below supported ledger precision"],
  ])("refuses %s", (_name, change, message) => {
    expect(() => receiptAmounts(receipt(change))).toThrow(message);
  });
});
