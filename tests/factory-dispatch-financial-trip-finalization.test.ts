/**
 * Trip charge arithmetic for a truck's financial posting. Posting itself is
 * exercised over HTTP in tests/factory-dispatch-trip-financial-posting-coverage.test.ts
 * and tests/factory-dispatch-trip-posting-db.test.ts, and the posted-truck
 * safeguards in tests/factory-dispatch-trip-financial-safeguards.test.ts.
 */
import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../server/lib/money";
import {
  buildTripChargePreview,
  type TripChargeRow,
} from "../server/routes/factory/customer-orders/loadingDispatchFinancialChargeModel";

const charge = (id: number, kind: TripChargeRow["kind"], amount: string): TripChargeRow => ({
  id,
  name: "charge" + id,
  kind,
  amount,
  currency: "USD",
  revision: 1,
  ledgerAccountId: id + 100,
  offsetLedgerAccountId: kind === "INTERNAL" ? 800 : null,
  erpChargeType: null,
  notes: null,
  lockedAt: null,
});

describe("Factory trip financial charge arithmetic", () => {
  it("balances the signed goods clearing / charge / discount journal to cents", () => {
    const charges = [charge(1, "BILLABLE", "7.25"), charge(2, "DISCOUNT", "2.10"), charge(3, "INTERNAL", "19.30")];
    const totals = buildTripChargePreview("150.40", charges);
    const debits = new MoneyDecimal(totals.customerTotal).plus(totals.discountTotal);
    const credits = new MoneyDecimal(totals.goodsSubtotal).plus(totals.billableChargesTotal);
    expect(debits.toFixed(2)).toBe("157.65");
    expect(credits.toFixed(2)).toBe("157.65");
    expect(totals.internalExpenseTotal).toBe("19.30");
  });
});
