/** Import journals, stock metadata carried between companies, and balances moved to another company. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { MoneyDecimal } from "../server/lib/money";
import {
  externalSupplierVoucherLines,
  sourceCostVoucherLines,
  sourceSaleVoucherLines,
} from "../server/services/intercompany/intercompanyImportVoucherLines";
import { assertSupplierBalancesMoved } from "../server/services/intercompany/payment-core/applySupplierTransferRehearsalChecks";
import { collectCutoverCompanyControls } from "../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import {
  historicalStockMetadata,
  type HistoricalGroup,
} from "../server/services/intercompany/payment-core/historicalOtwStockMetadata";
import { supplierTransferHoldReasons } from "../server/services/intercompany/payment-core/supplierTransferPlan";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

type Supplier = Parameters<typeof externalSupplierVoucherLines>[2];

describe("the journals of an intercompany import", () => {
  const accounts = { ar: 1, ap: 2, sales: 3, purchase: 4, cogs: 5, charges: 6, git: 7 };
  const signed = (lines: { ledgerAccountId?: number | null; debit?: unknown; credit?: unknown }[]) => {
    const totals = new Map<number, InstanceType<typeof MoneyDecimal>>();
    for (const line of lines) {
      const id = line.ledgerAccountId ?? 0;
      const amount = new MoneyDecimal(String(line.debit ?? 0)).minus(String(line.credit ?? 0));
      totals.set(id, (totals.get(id) ?? new MoneyDecimal(0)).plus(amount));
    }
    return [...totals].filter(([, sum]) => !sum.isZero()).map(([id, sum]) => [id, sum.toFixed(2)]);
  };

  it("owe the supplier the full landed order, and no payable line when nothing is owed", async () => {
    await withFactoryWorld(async (w) => {
      const id = await rowInserter(w.one)("suppliers", {
        company_id: w.companyId,
        code: `${w.tag}S`,
        legal_name: "External",
        email: `${w.tag}@x.test`,
      });
      const [external]: (Supplier | undefined)[] = await db.query.suppliers.findMany({
        where: (table, { eq }) => eq(table.id, id),
      });
      if (!external) throw new Error("supplier was not stored");
      const order = {
        originalPoNumber: "PO-1",
        lines: [],
        itemsTotal: "100.00",
        freight: "20.00",
        surcharge: "0.00",
        fumigation: "0.00",
        documentCharges: "0.00",
        discount: "0.00",
        otherCharges: "0.00",
        grandTotal: "120.00",
        supplierCredit: "120.00",
        chargeAccrualCredit: "0.00",
      };
      expect(externalSupplierVoucherLines(accounts, order, external)).toMatchObject([
        { ledgerAccountId: 4, debit: "120.00" },
        { supplierId: id, credit: "120.00" },
      ]);
      expect(externalSupplierVoucherLines(accounts, { ...order, supplierCredit: "0.00" }, external)).toHaveLength(1);
    });
  });

  it("resell at cost: only the receivable and the released purchase remain", () => {
    const sale = sourceSaleVoucherLines(accounts, "120.00");
    const cost = sourceCostVoucherLines(accounts, "120.00");
    expect(signed(sale)).toEqual([
      [1, "120.00"],
      [3, "-120.00"],
    ]);
    expect(signed([...sale, ...cost])).toEqual([
      [1, "120.00"],
      [4, "-120.00"],
    ]);
  });
});

describe("stock metadata carried to the properties company", () => {
  const PROPERTIES = 9;
  const group = (id: number, companyId: number, over: Partial<HistoricalGroup> = {}): HistoricalGroup => ({
    id,
    companyId,
    code: "RAGS",
    name: "Rags",
    active: true,
    deletedAt: null,
    ...over,
  });
  const source = { id: 1, companyId: 2, code: "A-1", stockGroupId: 10, categoryId: 20 };
  const category = { id: 20, companyId: 2, name: "Wipers", active: true };
  const input = {
    stockCatalog: [source],
    stockAliases: [{ companyId: 2, stockItemId: 1, aliasCode: "OLD-1" }],
    stockGroups: [group(10, 2)],
    stockCategories: [category],
  };
  const carried = (over: Partial<typeof input> = {}) =>
    historicalStockMetadata({ ...input, ...over }, source, undefined, PROPERTIES, "NEW-1");

  it("keeps the original codes as aliases with the group and category", () => {
    expect(carried()).toEqual({
      aliases: ["A-1", "OLD-1"],
      group: { code: "RAGS", name: "Rags" },
      category: "Wipers",
    });
  });

  it("never takes a generated migration code for an original one", () => {
    expect(() => historicalStockMetadata(input, source, undefined, PROPERTIES, "HST-2-1-A-1")).toThrow(
      "Generated HST stock codes cannot be used"
    );
  });

  it("stops for review instead of guessing an unclear group, category or code", () => {
    expect(() => carried({ stockGroups: [group(10, 2, { active: false })] })).toThrow("Stock group needs review");
    expect(() => carried({ stockCategories: [{ ...category, active: false }] })).toThrow(
      "Stock category needs review for item #1"
    );
    expect(() =>
      carried({ stockCategories: [category, { ...category, id: 21, companyId: PROPERTIES, name: "WIPERS" }] })
    ).toThrow("Properties category conflicts with original category");
    expect(() => carried({ stockGroups: [group(10, 2), group(11, PROPERTIES, { name: "Other" })] })).toThrow(
      "Properties stock group conflicts with original group"
    );
    expect(() => carried({ stockAliases: [{ companyId: 2, stockItemId: 1, aliasCode: "X".repeat(51) }] })).toThrow(
      "Invalid original stock alias"
    );
  });
});

describe("a supplier balance moved to another company", () => {
  it("is held when a third company posted on the receiving supplier", () => {
    const row = { canonical: "-30.00", recomputed: "-30.00", byCurrency: [] };
    const input = {
      source: { id: 1, companyId: 10 },
      target: { id: 2, companyId: 20 },
      sourceBalances: [],
      targetBalances: [{ ...row, companyId: 20 }],
      postingDate: "2026-12-07",
      sourceCurrency: "USD",
      targetCurrency: "USD",
      sourceOpeningCurrency: null,
      targetOpeningCurrency: null,
      issues: [],
      futureOrOptional: false,
      duplicates: false,
      closed: false,
      previouslyTransferred: false,
      ledgerBasisMismatch: false,
    };
    expect(supplierTransferHoldReasons(input)).toEqual([]);
    expect(supplierTransferHoldReasons({ ...input, targetBalances: [{ ...row, companyId: 30 }] })).toEqual([
      "target-foreign-posting-company-balance",
    ]);
  });

  it("must arrive in full at the receiving supplier", async () => {
    await withFactoryWorld(
      async (w) => {
        const id = await rowInserter(w.one)("suppliers", {
          company_id: w.companyId,
          code: `${w.tag}S`,
          legal_name: "Receiving",
          email: `${w.tag}@x.test`,
          opening_balance: "30",
        });
        const after = await db.transaction((tx) => collectCutoverCompanyControls(tx, w.companyId, "2026-06-30"));
        const [stored] = after.ledger.filter((row) => row.kind === "supplier" && row.id === id);
        const arrived = new MoneyDecimal(stored.historicalBaseClosing);
        expect(arrived.abs().toFixed(2)).toBe("30.00");
        const check = (expected: InstanceType<typeof MoneyDecimal>) => () =>
          assertSupplierBalancesMoved({ sourceAfter: after, targetAfter: after }, [], new Map([[id, expected]]));
        expect(check(arrived)).not.toThrow();
        expect(check(arrived.plus("0.01"))).toThrow("Target supplier balance did not reconcile");
      },
      { companyType: "erp" }
    );
  });
});
