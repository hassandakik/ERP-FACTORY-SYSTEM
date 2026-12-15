import { describe, expect, it } from "vitest";
import { toMoney, sumMoney } from "../server/lib/money";
import { buildFactoryVoucherRequest } from "../server/services/factory/factory-voucher-posting/factoryVoucherPosting";
import { defined } from "@shared/defined";

// The repair script itself runs in tests/repair-uk-basma-script.test.ts.
describe("UK BASMA source-backed posted vs operational reconciliation (company 12)", () => {
  it("the original goods at $0.75/kg differ by $2,254.10 from current saved .8684/kg", () => {
    const current = toMoney("19038").times("0.8684");
    const posted = toMoney("14278.50");
    expect(current.toFixed(4)).toBe("16532.5992");
    expect(current.minus(posted).toDecimalPlaces(2).toFixed(2)).toBe("2254.10");
    expect(toMoney("19038").times("0.75").toFixed(2)).toBe("14278.50");
  });
  it("freight $3361 was already booked to #812 debit / #805 credit, not supplier", () => {
    // Voucher 9627's credit is being transferred, not a new freight expense.
    expect(sumMoney(["2254.10", "3361.00"]).toFixed(2)).toBe("5615.10");
    expect(toMoney("-5615.10").plus("2254.10").plus("3361.00").toFixed(2)).toBe("0.00");
  });
  it("makes two balanced, USD-only, differently justified correcting vouchers", () => {
    const base = {
      companyId: 12,
      voucherType: "Journal" as const,
      voucherDate: "2026-10-15",
      currency: "USD",
      fxRateToUsd: "1",
      source: { sourceType: "factory-basma-repair", sourceId: "one" },
    };
    const goods = buildFactoryVoucherRequest({
      ...base,
      voucherNumber: "FACTORY-BASMA-GOODS-CATCHUP-20261015-126",
      description: "goods value difference",
      lines: [
        { ledgerAccountId: 814, debit: "2254.10" },
        { factorySupplierId: 38, credit: "2254.10" },
      ],
    });
    const freight = buildFactoryVoucherRequest({
      ...base,
      voucherNumber: "FACTORY-BASMA-FREIGHT-RECLASS-20261015-85",
      description: "existing freight credit reclassification",
      lines: [
        { ledgerAccountId: 805, debit: "3361.00" },
        { factorySupplierId: 38, credit: "3361.00" },
      ],
    });
    for (const { entries } of [goods, freight]) {
      expect(entries).toHaveLength(2);
      expect(entries[1].factorySupplierId).toBe(38);
      expect(
        toMoney(entries[0].debitAmount).minus(defined(entries[1].creditAmount, "entries[1].creditAmount")).isZero()
      ).toBe(true);
    }
  });
});
