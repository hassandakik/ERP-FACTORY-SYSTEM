/** Costing rules: importing a priced container, Kwacha purchases and salaries, removed late charges, and container costs on a customer statement. */
import { describe, expect, it } from "vitest";
import type { ParsedContainerPreview } from "../server/routes/import/poImportExcelParser";
import { consolidateContainerCharges } from "../server/services/factory/customers-core/containerChargeStatementRows";
import type { FactoryStatementRow } from "../server/services/factory/customers-core/statementRows";
import { MoneyDecimal } from "../server/lib/money";
import {
  assertPreparedZmwPurchaseCost,
  historicalUsdFromNativeZmw,
  valueZmwPurchaseAtLockedRate,
} from "../server/services/accounting/zambia/zambiaPurchaseCosting";
import { verifyDeletedCharge } from "../server/services/factory/post-offload-reconciliation/postOffloadReconciliationVerifyDeletedCharge";
import {
  createContainerImportPlan,
  type ConfirmedContainerSelection,
} from "../server/services/intercompany/container-trading-workbook/containerImportPlan";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("the plan of an imported container", () => {
  const workbook = (over: Partial<ParsedContainerPreview> = {}): ParsedContainerPreview => ({
    containerNumber: "MSCU-1",
    supplierCode: "SUP",
    itemsCount: 1,
    posCount: 1,
    itemsTotal: 100,
    charges: { freight: 10, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 0 },
    chargesTotal: 10,
    grandTotal: 110,
    pos: ["PO-1"],
    items: [
      {
        rowNum: 2,
        poNumber: "PO-1",
        containerNumber: "MSCU-1",
        supplierCode: "SUP",
        barcode: "A",
        stockItemId: 1,
        itemName: "Bales",
        quantity: 10,
        rate: 10,
        lineTotal: 100,
        currency: "USD",
        currencyExplicit: true,
        freight: 0,
        surcharge: 0,
        fumigation: 0,
        discount: 0,
        documentCharges: 0,
      },
    ],
    ...over,
  });
  const plan = (over: Partial<ParsedContainerPreview> = {}, selection: Partial<ConfirmedContainerSelection> = {}) =>
    createContainerImportPlan(workbook(over), {
      containerNumber: "MSCU-1",
      relationshipId: 5,
      chargesConfirmed: true,
      ...selection,
    });

  it("adds the workbook's charges to the goods", () => {
    expect(plan()).toMatchObject({ goodsTotal: "100.00", chargesNet: "10.00", landedTotal: "110.00" });
  });

  it.each<[string, () => unknown, string]>([
    [
      "another container was confirmed",
      () => plan({}, { containerNumber: "MSCU-2" }),
      "must match the uploaded workbook",
    ],
    ["it has no lines", () => plan({ items: [] }), "between 1 and 2,000 purchase lines"],
    ["its grand total is a cent off", () => plan({ grandTotal: 110.01 }), "grand total and charges do not reconcile"],
    [
      "an order number is longer than a hundred characters",
      () => plan({ items: [{ ...workbook().items[0], poNumber: "P".repeat(101) }] }),
      "original PO number on row 2 is too long",
    ],
    [
      "the evidence reference is longer than 250 characters",
      () => plan({}, { chargeEvidenceReference: "E".repeat(251) }),
      "charge evidence reference is too long",
    ],
    [
      "the discount takes the whole price",
      () =>
        plan({
          charges: { freight: 0, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 100 },
          chargesTotal: -100,
          grandTotal: 0,
        }),
      "invoice discount leaves an invalid external payable",
    ],
  ])("is refused when %s", (_label, attempt, message) => {
    expect(attempt).toThrow(message);
  });
});

/** The company keeps its books in dollars and shows Kwacha, at an approved 25 Kwacha to the dollar. */
async function zambia(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'erp', display_currency = 'ZMW' WHERE id = $1`, [w.companyId]);
  await rowInserter(w.one)("exchange_rates", {
    company_id: w.companyId,
    from_currency: "USD",
    to_currency: "ZMW",
    rate: 25,
    effective_date: "2026-01-01",
  });
}

describe("purchases and salaries in Kwacha", () => {
  it("cannot be valued with a rate that is not a number", () => {
    expect(() => historicalUsdFromNativeZmw("100", "twenty")).toThrow("purchase exchange rate is missing");
    expect(() =>
      valueZmwPurchaseAtLockedRate({
        date: "2026-01-10",
        historicalRate: "twenty",
        lines: [{ quantity: "1", rate: "25" }],
        charges: {},
      })
    ).toThrow("Historical purchase rate is invalid");
    expect(historicalUsdFromNativeZmw("100", "25")).toBe("4.00");
  });

  it("are accepted only when every dollar amount follows from its Kwacha amount", () =>
    withFactoryWorld(async (w) => {
      await zambia(w);
      const charges = ["Freight", "Surcharge", "Fumigation", "DocumentCharges", "Discount", "OtherCharges"];
      const check = (over: Record<string, unknown> = {}) =>
        assertPreparedZmwPurchaseCost(
          {
            companyId: w.companyId,
            currency: "ZMW",
            historicalExchangeRate: "25",
            historicalRateDate: "2026-01-10",
            nativeItemsTotal: "2500",
            nativeLineCount: 1,
            itemsTotal: "100.00",
            ...Object.fromEntries(charges.map((name) => [`native${name}`, "0"])),
            nativeFreight: "50",
            freight: "2.00",
            ...over,
          },
          "2026-01-10"
        );
      await expect(check()).resolves.toBeUndefined();
      await expect(check({ nativeLineCount: 0 })).rejects.toThrow("line count is missing");
      await expect(check({ nativeDiscount: null })).rejects.toThrow("PO charges are missing");
      await expect(check({ freight: "50.00" })).rejects.toThrow("inconsistent with the native Kwacha amount");
      await expect(check({ itemsTotal: "2500.00" })).rejects.toThrow("does not reconcile to original Kwacha");
    }));

  it("a Kwacha salary is kept in Kwacha next to its dollar value at today's approved rate", () =>
    withFactoryWorld(async (w) => {
      await zambia(w);
      const create = (salaryExchangeRate: string) =>
        w.agent.post("/api/employees").send({
          companyId: w.companyId,
          code: `${w.tag}E`,
          firstName: "Ada",
          lastName: "Phiri",
          joinDate: "2026-01-01",
          employeeType: "Worker",
          monthlySalary: "5000",
          salaryCurrency: "ZMW",
          salaryExchangeRate,
        });
      const stale = await create("24");
      expect(stale.status).toBeGreaterThanOrEqual(400);
      expect(stale.body.message).toContain("differs from the approved historical rate");
      const res = await create("25");
      expect(res.status, res.text).toBeLessThan(300);
      expect(
        await w.q(`SELECT monthly_salary AS usd, monthly_salary_zmw AS zmw FROM employees WHERE company_id = $1`, [
          w.companyId,
        ])
      ).toEqual([{ usd: "200.00", zmw: "5000.00" }]);
    }));
});

describe("checking a removed late container charge", () => {
  const CONTAINER = 77;
  async function check(
    w: FactoryWorld,
    options: { voucher?: "live" | "missing"; original?: false; reversal?: false | Record<string, unknown> }
  ) {
    const insert = rowInserter(w.one);
    const entry = (meta: object, sign: number, more: Record<string, unknown> = {}) =>
      insert("factory_daybook_entries", {
        company_id: w.companyId,
        tx_date: "2026-01-10",
        tx_type: "OTHER_CHARGE",
        description: "Late charge",
        reference_id: CONTAINER,
        currency_code: "EUR",
        amount_currency: 100 * sign,
        fx_rate_to_usd: "1.1",
        amount_usd: 110 * sign,
        meta_json: JSON.stringify(meta),
        ...more,
      });
    const original =
      options.original === false ? null : await entry({ sourceType: "POST_OFFLOAD_ADDITIONAL", chargeId: 9 }, 1);
    const reversal =
      options.reversal === false
        ? null
        : await entry(
            { sourceType: "POST_OFFLOAD_ADDITIONAL_REVERSAL", chargeId: 9, reversesDaybookEntryId: original },
            -1,
            options.reversal
          );
    const voucher =
      options.voucher === "live"
        ? await insert("vouchers", {
            company_id: w.companyId,
            voucher_number: `${w.tag}POC`,
            voucher_type: "Journal",
            voucher_date: "2026-01-10",
            total_amount: 100,
          })
        : options.voucher === "missing"
          ? 2_147_483_000
          : null;
    const accountingIssues: string[] = [];
    const checked = await verifyDeletedCharge({
      client: {
        query: async <T>(text: string, params?: unknown[]) => {
          const rows = await w.q<T>(text, params);
          return { rows, rowCount: rows.length };
        },
      },
      companyId: w.companyId,
      containerId: CONTAINER,
      charge: {
        id: 9,
        amount: "100",
        currency_code: "EUR",
        fx_rate_to_usd: "1.1",
        ledger_account_id: null,
        supplier_id: null,
        voucher_id: voucher,
        daybook_entry_id: original,
        reversal_daybook_entry_id: reversal,
        deleted_at: new Date("2026-01-11T00:00:00Z"),
      },
      accountingIssues,
    });
    return { ...checked, issues: accountingIssues };
  }

  it.each<[string, Parameters<typeof check>[1], string[]]>([
    ["an exact reversal", {}, []],
    ["a voucher that still counts", { voucher: "live" }, ["deleted charge still has an active voucher"]],
    ["a voucher that is gone", { voucher: "missing" }, ["deleted charge voucher is missing"]],
    ["no reversing entry", { reversal: false }, ["deleted charge has no reversing daybook entry"]],
    ["no original entry", { original: false }, ["original daybook entry is missing"]],
    ["a reversal of another container", { reversal: { reference_id: 78 } }, ["scope or metadata is invalid"]],
    [
      "a part reversal",
      { reversal: { amount_currency: -90, amount_usd: -110 } },
      ["transaction amount does not negate"],
    ],
    ["another dollar amount", { reversal: { amount_usd: -100 } }, ["USD amount does not negate"]],
  ])("with %s lists exactly what is wrong", (_label, options, expected) =>
    withFactoryWorld(async (w) => {
      const { issues, reversalChecked, daybookChecked } = await check(w, options);
      expect(issues).toEqual(expected.map((text) => expect.stringContaining(text)));
      expect([reversalChecked, daybookChecked]).toEqual([options.reversal !== false, options.original !== false]);
    })
  );
});

describe("container costs on a customer statement", () => {
  it("of one day are one line, with the total of both charges", () => {
    const charge = (referenceId: number, amount: number): FactoryStatementRow => ({
      id: `ve-${referenceId}`,
      customerId: 7,
      companyId: 1,
      transactionDate: "2026-01-13",
      transactionType: "JOURNAL",
      referenceType: "VOUCHER",
      referenceId,
      referenceNumber: `J-${referenceId}`,
      description: "Clearance for container - CAAU5379196",
      debitAmount: amount.toFixed(2),
      creditAmount: "0",
      balance: "0",
      rowNote: null,
      currency: "USD",
      _fromVoucher: true,
      notInLedger: false,
      notInLedgerLabel: null,
      ledgerEffect: new MoneyDecimal(amount),
      combinedEffect: new MoneyDecimal(amount),
    });
    const rows = consolidateContainerCharges([charge(11, 710), charge(12, 90.5)], new Map([[90, "CAAU5379196"]]));
    expect(rows).toMatchObject([{ transactionType: "CONTAINER_COST", debitAmount: "800.50", referenceId: 90 }]);
    expect(rows[0].ledgerEffect.toFixed(2)).toBe("800.50");
  });
});
