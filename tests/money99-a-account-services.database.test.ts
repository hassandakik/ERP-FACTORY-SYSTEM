/** What the account helpers behind vouchers keep true: employee balances, durable identities, cash summaries, FX revaluation. */
import { describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { utcToday } from "../server/lib/dateUtils";
import { getCashLedgerAccountSummary } from "../server/services/accounting/cashLedgerAccountSummaryService";
import { applyEmployeeBalanceDeltasTx } from "../server/services/accounting/employeeBalancePosting";
import { postFxRevaluation } from "../server/services/accounting/fxRevaluationPosting";
import {
  applyGoldenCoastOwnerWithdrawalTemplate,
  matchGoldenCoastOwnerWithdrawalJournal,
} from "../server/services/accounting/golden-coast/goldenCoastOwnerWithdrawalJournal";
import { insertInfrastructureVoucherTx } from "../server/services/accounting/infrastructureVoucherIdentity";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, linesOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

describe("employee balances follow their vouchers", () => {
  it("moves the employee an EMP- ledger names, ignores an unknown one, and refuses bad ids and amounts", async () => {
    await erp(async (w) => {
      const employee = await rowInserter(w.one)("employees", {
        company_id: w.companyId,
        code: `${w.tag}E`,
        first_name: "Ann",
        last_name: "Lee",
        join_date: "2026-01-01",
        current_balance: "10.00",
      });
      const named = await ledgerOf(w, `EMP-${w.tag}E`, "Liability");
      const unknown = await ledgerOf(w, "EMP-NOBODY", "Liability");
      const post = (entries: Parameters<typeof applyEmployeeBalanceDeltasTx>[0]["entries"]) =>
        db.transaction((tx) => applyEmployeeBalanceDeltasTx({ tx, companyId: w.companyId, entries }));
      await post([
        { ledgerAccountId: named, debitAmount: "0", creditAmount: "40.00" },
        { ledgerAccountId: named, debitAmount: "15.00", creditAmount: "0" },
        { ledgerAccountId: unknown, debitAmount: "0", creditAmount: "99.00" },
      ]);
      const balance = () =>
        w.q(
          "SELECT current_balance::float AS b, total_deposits::float AS d, total_withdrawals::float AS o FROM employees WHERE id=$1",
          [employee]
        );
      expect(await balance()).toEqual([{ b: 35, d: 40, o: 15 }]);
      await expect(post([{ employeeId: 0, creditAmount: "5" }])).rejects.toThrow("Invalid employeeId");
      await expect(post([{ employeeId: employee, creditAmount: "-5" }])).rejects.toThrow("invalid amount");
      await expect(post([{ employeeId: 2_147_483_000, creditAmount: "5" }])).rejects.toThrow("not found in company");
      expect(await balance()).toEqual([{ b: 35, d: 40, o: 15 }]);
    });
  });
});

describe("a voucher posted under a durable source identity", () => {
  it("repairs an empty shell on a changed retry, and refuses a rebound key or an invalid company", async () => {
    await erp(async (w) => {
      const voucher = (totalAmount: string, companyId = w.companyId) => ({
        companyId,
        voucherNumber: `${w.tag}INF`,
        voucherType: "Journal",
        voucherDate: "2026-06-15",
        totalAmount,
      });
      const source = { sourceType: "import", sourceId: "batch-1", idempotencyKey: `${w.tag}:batch-1` };
      const insert = (total: string, over: Partial<typeof source> = {}, companyId?: number) =>
        db.transaction((tx) => insertInfrastructureVoucherTx(tx, voucher(total, companyId), { ...source, ...over }));
      const first = await insert("10.00");
      expect(first.replayed).toBe(false);
      const repaired = await insert("25.00");
      expect(repaired).toMatchObject({ replayed: true, voucher: { id: first.voucher.id } });
      expect(Number(repaired.voucher.totalAmount)).toBe(25);
      await expect(insert("25.00", { sourceId: "batch-2" })).rejects.toMatchObject({
        code: "POSTING_IDEMPOTENCY_CONFLICT",
      });
      await expect(insert("25.00", {}, 0)).rejects.toMatchObject({ code: "POSTING_COMPANY_INVALID" });
      expect(await w.q("SELECT total_amount::float AS t FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual([
        { t: 25 },
      ]);
    });
  });
});

describe("a cash account's currency summary", () => {
  it("keeps unconverted legacy lines and an opening with no currency out of the USD total and marks it provisional", async () => {
    await erp(async (w) => {
      const cash = await ledgerOf(w, `${w.tag}CASH`, "Cash", { opening_balance: "70.00", opening_balance_side: "Cr" });
      const income = await ledgerOf(w, `${w.tag}INC`, "Income");
      await voucherOf(w, [
        [cash, "30.00", "0"],
        [income, "0", "30.00"],
      ]);
      await asStoredEvidence(w, () =>
        voucherOf(
          w,
          [
            [cash, "6000.00", "0"],
            [income, "0", "6000.00"],
          ],
          { currency: "CFA" }
        )
      );
      await expect(getCashLedgerAccountSummary(w.companyId, cash)).resolves.toMatchObject({
        unresolvedLegacyEntryCount: 1,
        unresolvedLegacyNetRaw: expect.stringMatching(/^6000\.0+$/),
        openingBalanceCurrencyUnresolved: true,
        unresolvedOpeningBalanceRaw: expect.stringMatching(/^-70\.0+$/),
        historicalBaseBalance: expect.stringMatching(/^30\.0+$/),
        currentTranslatedBaseBalance: null,
        totalsProvisional: true,
      });
    });
  });
});

describe("posting an FX revaluation", () => {
  /** 61,200 CFA received at 612 (100.00 USD), now worth 102.00 at 600; held in cash or by a customer. */
  async function cfaHolding(w: FactoryWorld, holder: Row = {}) {
    const today = utcToday();
    const cash = await ledgerOf(w, `${w.tag}CFA`, "Cash");
    const income = await ledgerOf(w, `${w.tag}INC`, "Income");
    await rowInserter(w.one)("exchange_rates", {
      company_id: w.companyId,
      from_currency: "USD",
      to_currency: "CFA",
      rate: "600",
      effective_date: today,
    });
    const native = {
      transaction_currency: "CFA",
      historical_exchange_rate: "612",
      rate_convention: "TRANSACTION_PER_BASE",
    };
    await voucherOf(
      w,
      [
        [
          cash,
          "100.00",
          "0",
          {
            ...native,
            transaction_debit_amount: "61200",
            transaction_credit_amount: "0",
            base_debit_amount: "100",
            base_credit_amount: "0",
            ...holder,
          },
        ],
        [income, "0", "100.00"],
      ],
      { voucher_date: today }
    );
    return { cash, income, today };
  }
  const revalue = (w: FactoryWorld) =>
    postFxRevaluation({
      companyId: w.companyId,
      actor: { userId: w.userId, username: w.username },
      reason: "Rate saved",
    });
  const journals = (w: FactoryWorld) =>
    w.q<{ voucher_id: number }>(
      "SELECT voucher_id FROM accounting_posting_requests WHERE company_id = $1 AND source_type = 'fx-unrealized-revaluation'",
      [w.companyId]
    );

  it("raises a customer's foreign balance to today's rate against the gain account, once", async () => {
    await erp(async (w) => {
      const customer = await rowInserter(w.one)("customers", {
        company_id: w.companyId,
        code: `${w.tag}CU`,
        legal_name: "CFA Customer",
      });
      await cfaHolding(w, { ledger_account_id: null, customer_id: customer });
      await expect(revalue(w)).resolves.toMatchObject({ status: "posted", netGainUsd: "2.00" });
      const [journal] = await journals(w);
      const lines = await w.q(
        `SELECT ve.customer_id, la.code, (ve.debit_amount - ve.credit_amount)::float AS net
           FROM voucher_entries ve LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id
          WHERE ve.voucher_id = $1 ORDER BY net DESC`,
        [journal.voucher_id]
      );
      expect(lines).toEqual([
        { customer_id: customer, code: null, net: 2 },
        { customer_id: null, code: "FX-REVALUATION", net: -2 },
      ]);
      await expect(revalue(w)).resolves.toMatchObject({ status: "nothing_to_post" });
      expect(await journals(w)).toHaveLength(1);
    });
  });

  it("posts nothing for a company whose books are not in USD, or in a closed period", async () => {
    await erp(async (w) => {
      await cfaHolding(w);
      const send = w.client.query.bind(w.client);
      const closed = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
        return String(text).includes("erp_assert_accounting_date_open(")
          ? Promise.reject(new Error("The accounting period is closed"))
          : Reflect.apply(send, w.client, args);
      });
      await expect(revalue(w)).resolves.toMatchObject({ status: "skipped", reason: expect.stringContaining("closed") });
      closed.mockRestore();
      await w.q("UPDATE companies SET base_currency = 'ZMW' WHERE id = $1", [w.companyId]);
      await expect(revalue(w)).resolves.toMatchObject({
        status: "skipped",
        reason: expect.stringContaining("not USD"),
      });
      expect(await journals(w)).toEqual([]);
    });
  });

  it("posts nothing while the gain account is mistyped, deleted, or already used by a manual USD revaluation", async () => {
    await erp(async (w) => {
      const { cash, today } = await cfaHolding(w);
      const gain = await ledgerOf(w, "FX-REVALUATION", "Asset", { name: "FX Revaluation Gain/Loss" });
      await expect(revalue(w)).resolves.toMatchObject({
        status: "skipped",
        reason: expect.stringContaining('typed "Asset" but must be "Indirect Expense"'),
      });
      await w.q("UPDATE ledger_accounts SET account_type = 'Indirect Expense', deleted_at = NOW() WHERE id = $1", [
        gain,
      ]);
      await expect(revalue(w)).rejects.toThrow("account is unavailable");
      await w.q("UPDATE ledger_accounts SET deleted_at = NULL WHERE id = $1", [gain]);
      const manual = await voucherOf(
        w,
        [
          [cash, "2.00", "0"],
          [gain, "0", "2.00"],
        ],
        { description: "FX revaluation June", voucher_date: today }
      );
      await postedAs(w, manual, "manual-journal");
      await w.q(
        `UPDATE voucher_entries SET transaction_currency = 'USD', rate_convention = 'IDENTITY',
           historical_exchange_rate = 1 WHERE voucher_id = $1`,
        [manual]
      );
      await expect(revalue(w)).resolves.toMatchObject({
        status: "skipped",
        reason: expect.stringContaining("manual FX journal"),
      });
      expect(await journals(w)).toEqual([]);
      expect(await linesOf(w, manual)).toEqual([
        [cash, "2.00", "0.00"],
        [gain, "0.00", "2.00"],
      ]);
    });
  });
});

describe("the Golden Coast owner-withdrawal template", () => {
  it("reuses or repairs its clearing account, and refuses one that is deleted or has another role", async () => {
    await withFactoryWorld(
      async (w) => {
        const gc = await ledgerOf(w, `${w.tag}GC`, "Liability", { name: "GC Sales Cash", sub_type: "sp_payable" });
        const owner = await ledgerOf(w, `${w.tag}HD`, "Equity", { sub_type: "gc_owner_capital" });
        const lines = (amount: string) => [
          { type: "DR" as const, accountType: "ledger", accountId: owner, amount },
          { type: "CR" as const, accountType: "ledger", accountId: gc, amount },
        ];
        const match = (amount: string) =>
          matchGoldenCoastOwnerWithdrawalJournal({ companyId: w.companyId, entries: lines(amount) });
        await expect(match("ten")).resolves.toBeNull();
        const found = await match("75.50");
        if (!found) throw new Error("the withdrawal was not recognised");
        const apply = () => applyGoldenCoastOwnerWithdrawalTemplate(w.companyId, found);
        const first = await apply();
        const clearing = Number(first.clearingAccountId);
        expect(first.entries.map((entry) => [entry.type, entry.accountId, entry.amount])).toEqual([
          ["DR", owner, "75.50"],
          ["DR", gc, "75.50"],
          ["CR", clearing, "151.00"],
        ]);
        await expect(apply()).resolves.toMatchObject({ clearingAccountId: clearing });
        await w.q(
          "UPDATE ledger_accounts SET name = 'Old', account_type = 'Liability', is_hidden = false WHERE id = $1",
          [clearing]
        );
        await expect(apply()).resolves.toMatchObject({ clearingAccountId: clearing });
        expect(
          await w.q("SELECT name, account_type, is_hidden FROM ledger_accounts WHERE id = $1", [clearing])
        ).toEqual([{ name: "GC Owner Withdrawal Clearing", account_type: "Equity", is_hidden: true }]);
        await w.q("UPDATE ledger_accounts SET sub_type = 'capital' WHERE id = $1", [clearing]);
        await expect(apply()).rejects.toThrow("already used by another ledger role");
        await w.q("UPDATE ledger_accounts SET deleted_at = NOW() WHERE id = $1", [clearing]);
        await expect(apply()).rejects.toThrow("restore it from Deleted Items");
      },
      { companyType: "supplier_partner" }
    );
  });
});
