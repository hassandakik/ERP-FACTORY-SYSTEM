import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { resolveFactoryWorkerExpenseLedger } from "../server/services/payroll/resolveFactoryWorkerExpenseLedger";
import { resolveGoldenCoastPayment } from "../server/services/pos/edit/resolveGoldenCoastPayment";
import {
  activeSingleAccount,
  cashTargetNames,
  findHadiPostingLocation,
  findMatchingHadiCashTarget,
  resolveCashTarget,
  resolvePair,
  target,
} from "../server/services/pos/goldenCoastPosAccountingResolveCashTarget";
import {
  isGeneratedGoldenCoastSettlementVoucher,
  requireGoldenCoastSettlementClientSaleId,
} from "../server/services/pos/goldenCoastPosAccountingHelpers";
import { recalculateClosedPosShiftForOptionalToggleTx } from "../server/services/pos/posOptionalShift";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const inTx = <T>(work: (tx: Tx) => Promise<T>) => db.transaction(work);

const bankIn = (w: ReportWorld, name: string, over: object = {}) =>
  rowInserter(w.one)("bank_accounts", {
    company_id: w.companyId,
    code: `${w.tag}${name}${Math.random().toString(36).slice(2, 7)}`,
    name,
    bank_name: "First",
    account_number: "1",
    ...over,
  });

/** An audited rename of one account. */
const renamed = (w: ReportWorld, table: string, id: number, old: string, now: string) =>
  rowInserter(w.one)("audit_log", {
    company_id: w.companyId,
    user_id: w.userId,
    username: w.username,
    table_name: table,
    record_id: id,
    action: "update",
    changes: JSON.stringify({ name: { old, new: now } }),
  });

describe("choosing the accounts of a Golden Coast POS settlement", () => {
  it("needs exactly one configured account of the right type", () =>
    withReportWorld(async (w) => {
      const find = (types?: string[]) =>
        inTx((tx) => activeSingleAccount(tx, w.companyId, "gc_sales_cash", "Sales cash", types));
      await expect(find()).rejects.toThrow(`Sales cash is not configured for company ${w.companyId}`);
      const cash = await w.ledger("Till", "Cash", { subType: "gc_sales_cash" });
      expect(await find()).toEqual({ id: cash, name: "Till" });
      expect(await find(["Cash", "Bank"])).toEqual({ id: cash, name: "Till" });
      await expect(find(["Bank", "Loan"])).rejects.toThrow("Sales cash must have account type Bank or Loan");
      await w.ledger("Till 2", "Cash", { subType: "gc_sales_cash" });
      await expect(find()).rejects.toThrow(
        "Sales cash is ambiguous; repair duplicate active gc_sales_cash accounts first"
      );
    }));

  it("accepts only an active cash or bank account of the company", () =>
    withReportWorld(async (w) => {
      const cash = await w.ledger("Till", "Cash");
      const income = await w.ledger("Sales", "Income");
      const bank = await bankIn(w, "Main bank");
      const closed = await bankIn(w, "Old bank", { active: false });
      const resolve = (kind: "cash" | "bank", id: number) => inTx((tx) => resolveCashTarget(tx, w.companyId, kind, id));
      const till = await resolve("cash", cash);
      const main = await resolve("bank", bank);
      expect([till, main]).toEqual([
        { kind: "ledger", id: cash, name: "Till" },
        { kind: "bank", id: bank, name: "Main bank" },
      ]);
      expect([target(till), target(main)]).toEqual([{ ledgerAccountId: cash }, { bankAccountId: bank }]);
      await expect(resolve("cash", income)).rejects.toThrow(`Payment cash account ${income} is not active`);
      await expect(resolve("bank", closed)).rejects.toThrow(`Payment bank account ${closed} is not active`);
    }));

  it("finds HADI's matching account by name or by an audited earlier name", () =>
    withReportWorld(async (w) => {
      const find = (names: string | string[]) => inTx((tx) => findMatchingHadiCashTarget(tx, w.companyId, names));
      await expect(find("Kitwe cash")).rejects.toThrow("No active HADI Cash/Bank account matches the payment account");
      const bank = await bankIn(w, "Kitwe cash");
      expect(await find("KITWE CASH")).toEqual({ kind: "bank", id: bank, name: "Kitwe cash" });
      const second = await bankIn(w, "Other");
      await renamed(w, "bank_accounts", second, "Kitwe cash", "Other");
      await expect(find("Kitwe cash")).rejects.toThrow("HADI bank account mapping is ambiguous");

      const ledger = await w.ledger("Counter", "Cash");
      await renamed(w, "ledger_accounts", ledger, "Kitwe cash", "Counter");
      expect(await find(["none", "Kitwe cash"])).toEqual({ kind: "ledger", id: ledger, name: "Counter" });
      await w.ledger("Kitwe cash", "Bank");
      await expect(find("Kitwe cash")).rejects.toThrow("HADI cash ledger mapping is ambiguous");

      expect(
        await inTx(async (tx) => [
          await cashTargetNames(tx, w.companyId, { kind: "ledger", id: ledger, name: "Counter" }),
          await cashTargetNames(tx, w.companyId, { kind: "bank", id: second, name: "Other" }),
          await cashTargetNames(tx, w.companyId, { kind: "bank", id: bank, name: "Kitwe cash" }),
        ])
      ).toEqual([["Counter", "Kitwe cash"], ["Other", "Kitwe cash"], ["Kitwe cash"]]);
    }));

  it("needs a distinct active parent company with a location", () =>
    withReportWorld(async (w) => {
      const parent = await w.otherCompany();
      const pair = () => inTx((tx) => resolvePair(tx, w.companyId));
      const noParent = "Golden Coast must have an active, distinct parent HADI company";
      await expect(pair()).rejects.toThrow(noParent);
      const setParent = (id: number) =>
        w.q("UPDATE companies SET parent_company_id = $1 WHERE id = $2", [id, w.companyId]);
      await setParent(parent);
      expect(await pair()).toEqual({ parentCompanyId: parent });
      await w.q("UPDATE companies SET active = false WHERE id = $1", [parent]);
      await expect(pair()).rejects.toThrow("Golden Coast parent HADI company is missing or inactive");
      await w.q("UPDATE companies SET active = false WHERE id = $1", [w.companyId]);
      await expect(pair()).rejects.toThrow(noParent);

      expect(await inTx((tx) => findHadiPostingLocation(tx, w.companyId))).toBe(w.locationId);
      await expect(inTx((tx) => findHadiPostingLocation(tx, parent))).rejects.toThrow(
        "HADI has no active location for the Golden Coast POS cash receipt"
      );
    }));
});

describe("the payment of an edited Golden Coast sale", () => {
  const bankEntry = { bankAccountId: 7, ledgerAccountId: null };
  const cashEntry = { bankAccountId: null, ledgerAccountId: 8 };
  it.each([
    ["bank", "9", undefined, { normalizedPaymentId: 9, normalizedPaymentType: "bank" }],
    ["cash", 9, bankEntry, { normalizedPaymentId: 9, normalizedPaymentType: "cash" }],
    [undefined, undefined, bankEntry, { normalizedPaymentId: 7, normalizedPaymentType: "bank" }],
    ["credit", null, cashEntry, { normalizedPaymentId: 8, normalizedPaymentType: "cash" }],
  ])("type %s and account %s over %o", (type, id, old, expected) => {
    expect(resolveGoldenCoastPayment(type, id, old)).toEqual(expected);
  });

  it.each([[undefined], ["abc"], [-3]])("refuses the account %s", (id) => {
    expect(() => resolveGoldenCoastPayment("cash", id, undefined)).toThrow(
      "Golden Coast POS edit requires a valid cash or bank payment account"
    );
  });

  it("recognises only vouchers its own settlement made for that sale", () =>
    withReportWorld(async (w) => {
      const id = await w.voucher("Journal", "2026-10-01");
      const load = async (number: string, description: string | null) => {
        await w.q("UPDATE vouchers SET voucher_number = $1, description = $2 WHERE id = $3", [number, description, id]);
        const row = await db.query.vouchers.findFirst({ where: (v, { eq }) => eq(v.id, id) });
        if (!row) throw new Error("voucher missing");
        return isGeneratedGoldenCoastSettlementVoucher(row, "s1");
      };
      expect(await load("GC-POS-s1-1", "Golden Coast POS cash received by HADI")).toBe(true);
      expect(await load("GC-POS-s1-1", "Golden Coast POS payable reclassification")).toBe(true);
      expect(await load("GC-POS-s1-1", "Golden Coast POS settlement reversal 4")).toBe(true);
      expect(await load("GC-POS-s1-1", null)).toBe(false);
      expect(await load("GC-POS-s2-1", "Golden Coast POS cash received by HADI")).toBe(false);
    }));

  it("requires the sale identity for a settlement", () => {
    expect(requireGoldenCoastSettlementClientSaleId(" s1 ")).toBe("s1");
    for (const missing of [null, undefined, " "]) {
      expect(() => requireGoldenCoastSettlementClientSaleId(missing)).toThrow("Golden Coast POS requires clientSaleId");
    }
  });
});

describe("a closed POS shift after a sale is suspended or put back", () => {
  it("recounts only the closed shift's live sales", () =>
    withReportWorld(async (w) => {
      const shift = await rowInserter(w.one)("pos_shifts", {
        company_id: w.companyId,
        location_id: w.locationId,
        user_id: w.userId,
        username: w.username,
        status: "closed",
        opening_cash: 10,
        closing_cash: 55,
      });
      for (const [total, optional, type] of [
        [30, false, "Sales"],
        [9, true, "Sales"],
        [5, false, "Receipt"],
      ] as const) {
        const id = await w.voucher(type, "2026-10-01", { total, optional });
        await w.q("UPDATE vouchers SET shift_id = $1 WHERE id = $2", [shift, id]);
      }
      const recount = (over: object = {}) =>
        inTx((tx) =>
          recalculateClosedPosShiftForOptionalToggleTx(tx, {
            companyId: w.companyId,
            shiftId: shift,
            voucherType: "Sales",
            ...over,
          })
        );
      const totals = () =>
        w.q(
          "SELECT sales_count, sales_total::text, expected_cash::text, variance::text FROM pos_shifts WHERE id = $1",
          [shift]
        );
      const before = await totals();
      await recount({ voucherType: "Receipt" });
      await recount({ shiftId: null });
      await recount({ companyId: await w.otherCompany() });
      expect(await totals()).toEqual(before);
      await recount();
      const counted = { sales_count: 1, sales_total: "30.00", expected_cash: "40.00", variance: "15.00" };
      expect(await totals()).toEqual([counted]);
      await w.q("UPDATE pos_shifts SET closing_cash = NULL WHERE id = $1", [shift]);
      await recount();
      expect(await totals()).toEqual([{ ...counted, variance: "-40.00" }]);
      await w.q("UPDATE pos_shifts SET status = 'open', sales_count = 99 WHERE id = $1", [shift]);
      await recount();
      expect(await totals()).toMatchObject([{ sales_count: 99 }]);
    }));
});

describe("a factory worker's own expense account", () => {
  it("is created once per worker and refuses a wrong group or type", () =>
    withReportWorld(async (w) => {
      const parent = await w.ledger("Wages", "Expense");
      const other = await w.ledger("Other", "Expense");
      const worker = (name: string) =>
        rowInserter(w.one)("factory_workers", { company_id: w.companyId, full_name: name });
      const amal = await worker("Amal");
      const resolve = (id: number, name: string, kind: "salary" | "bonus" = "salary", group = parent) =>
        resolveFactoryWorkerExpenseLedger(db, w.companyId, id, name, group, kind);
      const created = await resolve(amal, "Amal");
      expect(await resolve(amal, "Amal renamed")).toEqual(created);
      expect(await w.q("SELECT code, name, parent_id FROM ledger_accounts WHERE id = $1", [created.id])).toEqual([
        { code: `FACTORY-WORKER-SALARY-${amal}`, name: `Salary Expense - Amal (#${amal})`, parent_id: parent },
      ]);
      const invalid = `Invalid salary expense ledger #${created.id} for worker #${amal}; review its type and group.`;
      await expect(resolve(amal, "Amal", "salary", other)).rejects.toThrow(invalid);
      await w.q("UPDATE ledger_accounts SET active = false WHERE id = $1", [created.id]);
      await expect(resolve(amal, "Amal")).rejects.toThrow(invalid);

      const legacy = await w.ledger("Bonus Expense - Amal", "Expense");
      await w.q("UPDATE ledger_accounts SET parent_id = $1 WHERE id = $2", [parent, legacy]);
      expect(await resolve(amal, "Amal", "bonus")).toEqual({ id: legacy });
      const twin = await worker("Amal");
      await expect(resolve(twin, "Amal", "bonus")).rejects.toThrow(
        `Ambiguous historical bonus ledger for worker #${twin}; an explicit worker mapping is required.`
      );
    }));
});
