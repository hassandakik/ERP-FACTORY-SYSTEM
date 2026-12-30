/** The assistant's balances are the balance engine's, whichever way an entry was posted. */
import { describe, expect, it } from "vitest";
import { loadChatDraftAccountBalances } from "../server/chat/draftBalanceBatchReads";
import { db } from "../server/db";
import { loadStatementNetBefore } from "../server/services/accounting/balances/statementNetBefore";
import { askReport } from "./helpers/chatReport";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

/** A bank, a supplier and a customer, each with entries posted straight to it. */
async function seedParties(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const party = { company_id: w.companyId, opening_balance: 100 };
  const linked = await w.ledger("Buyer account", "Asset");
  const bank = await insert("bank_accounts", {
    ...party,
    code: `${w.tag}B`,
    name: "City Bank",
    bank_name: "City",
    account_number: "1",
    opening_balance_side: "Dr",
  });
  const supplier = await insert("suppliers", {
    ...party,
    code: `${w.tag}S`,
    legal_name: "Cloth Mill",
    email: "mill@example.test",
    opening_balance_side: "Cr",
  });
  const customer = await insert("customers", {
    ...party,
    code: `${w.tag}C`,
    legal_name: "Buyer",
    opening_balance_side: "Dr",
    ledger_account_id: linked,
  });
  const post = async (date: string, column: string, id: number, dr: number, cr: number, voucher?: number) => {
    const voucherId = voucher ?? (await w.voucher("Journal", date));
    await insert("voucher_entries", {
      voucher_id: voucherId,
      company_id: w.companyId,
      [column]: id,
      debit_amount: dr,
      credit_amount: cr,
    });
    return voucherId;
  };
  const bought = await post("2026-02-01", "supplier_id", supplier, 0, 400);
  await post("2026-02-01", "bank_account_id", bank, 400, 0, bought);
  const sold = await post("2026-02-03", "ledger_account_id", linked, 250, 0);
  await post("2026-02-03", "bank_account_id", bank, 0, 250, sold);
  return { linked, bank, supplier, customer };
}

describe("chat balances", () => {
  it("counts entries posted straight to a bank, supplier or customer", () =>
    withReportWorld(async (w) => {
      await seedParties(w);
      const banks = await askReport(w.companyId, "bank_account_list");
      expect(banks.stats).toEqual({ "Bank Accounts": "1", "Net Balance": "250.00 Dr" });
      const cash = await askReport(w.companyId, "cash_position");
      expect(cash.stats).toEqual({ "City Bank (Bank)": "250.00", "TOTAL CASH & BANK": "250.00" });
      expect((await askReport(w.companyId, "outstanding_suppliers")).rows).toEqual([["Cloth Mill", "500.00"]]);
      expect((await askReport(w.companyId, "overdue_payments")).rows).toEqual([["Buyer", "350.00", "2026-02-03"]]);
    }));

  it("shows a trial balance whose debits equal its credits", () =>
    withReportWorld(async (w) => {
      await seedParties(w);
      const trial = await askReport(w.companyId, "trial_balance", { dateFrom: "2026-02-01", dateTo: "2026-02-28" });
      expect(trial.rows?.at(-1)).toEqual(["", "GRAND TOTAL", "", "650.00", "650.00", "0.00", "—"]);
    }));

  it("puts the opening balance in a draft's balance before, through a customer's linked account too", () =>
    withReportWorld(async (w) => {
      const { linked } = await seedParties(w);
      const rent = await w.ledger("Rent", "Expense", { opening: 40, side: "Dr" });
      const balances = await loadChatDraftAccountBalances(w.companyId, [rent, linked]);
      expect(balances).toEqual(
        new Map([
          [rent, 40],
          [linked, 350],
        ])
      );
    }));

  it("brings forward an account's lines, and keeps a supplier's own lines apart from its payable evidence", () =>
    withReportWorld(async (w) => {
      const { linked, supplier } = await seedParties(w);
      const payable = await w.ledger("Payable", "Liability");
      const voucher = await w.voucher("Journal", "2026-02-02");
      await rowInserter(w.one)("voucher_entries", {
        voucher_id: voucher,
        ledger_account_id: payable,
        supplier_id: supplier,
        debit_amount: 0,
        credit_amount: 30,
      });
      const before = (target: "ledger" | "supplier" | "supplierPayableEvidence", id: number, date: string) =>
        loadStatementNetBefore(db, { companyId: w.companyId, target, id, before: date }).then(Number);
      expect(await before("ledger", linked, "2026-02-03")).toBe(0);
      expect(await before("ledger", linked, "2026-02-04")).toBe(250);
      expect(await before("supplier", supplier, "2026-03-01")).toBe(-400);
      expect(await before("supplierPayableEvidence", supplier, "2026-03-01")).toBe(-30);
    }));
});
