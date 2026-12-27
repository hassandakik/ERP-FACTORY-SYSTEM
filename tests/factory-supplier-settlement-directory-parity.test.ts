/**
 * Supplier directory card, its summary and the factory Net Position all use
 * the inside Settlement Statement's currency pools: one shared implementation
 * (server/services/factory/suppliers/balance/settlementPools.ts) and one formula,
 * USD + Σ(native pool × Factory Settings rate). No per-supplier special cases.
 *
 * The card, the inside statement and the Net Position agreeing is exercised over
 * HTTP in tests/factory-supplier-settlement-directory-route.test.ts, and the card's
 * sign and colour in tests/ui/factory-suppliers-directory-balance.test.tsx.
 */
import { describe, expect, it } from "vitest";
import type { factoryContainers } from "@shared/schema";
import {
  buildSettlementStatementRow,
  computeSettlementCurrencyGroups,
} from "../server/services/factory/suppliers/balance/settlementPools";
import { supplierUsdEquivalent } from "../server/services/factory/suppliers/balance/supplierUsdEquivalent";

type Container = typeof factoryContainers.$inferSelect;
const container = (overrides: Partial<Container>): Container =>
  ({
    id: 1,
    containerNumber: "C1",
    status: "OFFLOADED",
    currencyCode: "EUR",
    totalKg: "0",
    ratePerKg: "0",
    freight: "0",
    freightPaidBy: "supplier",
    freightCurrencyCode: "EUR",
    commissionAmount: "0",
    commissionCurrencyCode: null,
    createdAt: new Date("2026-10-01"),
    ...overrides,
  }) as Container;

const pools = (containers: Container[], fxFromAmount: string) =>
  computeSettlementCurrencyGroups({
    supplierId: 41,
    openingBalance: "0",
    isLinkedSupplier: false,
    statement: containers.map((c) => buildSettlementStatementRow(c, [], false)),
    charges: [],
    payments: [],
    voucherPayments: [],
    fxTransfers: [
      {
        fromSupplierId: 41,
        toSupplierId: 41,
        fromCurrencyCode: "EUR",
        fromAmount: fxFromAmount,
        toAmountUsd: "0",
        sourceType: "supplier",
      },
    ],
  }).map((g) => ({ currencyCode: g.currencyCode, balance: g.netPayable }));

describe("supplier settlement directory parity", () => {
  it("converts the statement pools with USD + Σ(native × configured rate)", () => {
    const equivalent = supplierUsdEquivalent(
      [
        { currencyCode: "USD", balance: "100.00" },
        { currencyCode: "EUR", balance: "42430.40" },
        { currencyCode: "AUD", balance: "-1000.00" },
      ],
      { EUR: 1.18, AUD: 0.65 }
    );
    expect(equivalent.usdEquivalentBalance).toBe((100 + 42430.4 * 1.18 - 650).toFixed(2));
    expect(supplierUsdEquivalent([{ currencyCode: "GBP", balance: "5" }], {}).usdEquivalentBalance).toBeNull();
  });

  it("drops OTW containers from the pool when the loader excludes them", () => {
    const offloaded = container({ id: 1, totalKg: "100000", ratePerKg: "0.5" });
    const otw = container({ id: 2, status: "IN_TRANSIT", totalKg: "10000", ratePerKg: "0.5", freight: "300" });
    const withOtw = pools([offloaded, otw], "20000");
    const withoutOtw = pools([offloaded], "20000");
    expect(withOtw).toEqual([{ currencyCode: "EUR", balance: "35300.00" }]);
    expect(withoutOtw).toEqual([{ currencyCode: "EUR", balance: "30000.00" }]);
    expect(supplierUsdEquivalent(withoutOtw, { EUR: 1.18 }).usdEquivalentBalance).toBe("35400.00");
  });
});
