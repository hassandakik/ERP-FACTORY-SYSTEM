/**
 * GET /api/accounts/ledger/:id/transactions?history=complete
 * (server/routes/accounts/sendAgentStatementHistory.ts): the complete
 * statement history is served only for the account's own company to users who
 * may see company-wide amounts, with a valid date range, as posted lines plus
 * the opening balance. A plain request keeps the ordinary statement. Rolled
 * back per test.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function ledgerWithLine(w: FactoryWorld) {
  const ledgerId = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
     VALUES ($1, $2, 'Statement agent', 'Asset', 100, 'Dr') RETURNING id`,
    [w.companyId, `${w.tag}LA`]
  );
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
     VALUES ($1, $2, 'Journal', '2026-03-02', 40) RETURNING id`,
    [w.companyId, `${w.tag}-SV1`]
  );
  await w.q(
    `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
     VALUES ($1, $2, 40, 0, 'statement line')`,
    [voucherId, ledgerId]
  );
  return ledgerId;
}

const statement = (w: FactoryWorld, ledgerId: number, query: Record<string, unknown> = {}) =>
  w.agent
    .get(`/api/accounts/ledger/${ledgerId}/transactions`)
    .query({ history: "complete", historyCompanyId: w.companyId, ...query });

describe("complete agent statement history", () => {
  it("serves every posted line with the opening balance, and the plain statement without history", async () => {
    await withFactoryWorld(async (w) => {
      const ledgerId = await ledgerWithLine(w);
      const plain = await w.agent.get(`/api/accounts/ledger/${ledgerId}/transactions`);
      expect(plain.status).toBe(200);
      expect(Array.isArray(plain.body.transactions)).toBe(true);

      const complete = await statement(w, ledgerId, { startDate: "2026-03-01", endDate: "2026-03-31" });
      expect(complete.status).toBe(200);
      expect(complete.headers["cache-control"]).toBe("private, no-store");
      expect(complete.body.companyId).toBe(w.companyId);
      expect(complete.body.items).toHaveLength(plain.body.transactions.length);
      expect(complete.body.items.every((item: { kind: string }) => item.kind === "posted")).toBe(true);
      expect(complete.body.metadata).toMatchObject({ postedCount: complete.body.items.length, memoCount: 0 });
      expect(complete.body.metadata).toHaveProperty("opening");
    });
  });

  it("returns stable entry IDs for customers and their linked ledgers", async () => {
    await withFactoryWorld(async (w) => {
      const ledgerId = await ledgerWithLine(w);
      const customerId = await w.one(
        `INSERT INTO customers (company_id, code, legal_name, ledger_account_id)
         VALUES ($1, $2, 'Statement customer', $3) RETURNING id`,
        [w.companyId, `${w.tag}SC`, ledgerId]
      );
      // Two entries in the same voucher must retain distinct line identities.
      await w.q(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
         SELECT voucher_id, ledger_account_id, 10, 0, 'second statement line'
         FROM voucher_entries WHERE ledger_account_id = $1`,
        [ledgerId]
      );
      for (const [type, id] of [["customer", customerId], ["ledger", ledgerId]] as const) {
        const result = await w.agent
          .get(`/api/accounts/${type}/${id}/transactions`)
          .query({ history: "complete", historyCompanyId: w.companyId });
        expect(result.status).toBe(200);
        const posted = result.body.items.filter((item: { kind: string }) => item.kind === "posted");
        expect(posted).toHaveLength(2);
        const ids = posted.map((item: { row: { id: number; entryId: number } }) => {
          expect(item.row.entryId).toBe(item.row.id);
          expect(Number.isSafeInteger(item.row.entryId)).toBe(true);
          expect(item.row.entryId).toBeGreaterThan(0);
          return item.row.entryId;
        });
        expect(new Set(ids).size).toBe(2);
        expect(result.body.metadata.postedCount).toBe(2);
      }
    });
  });

  it("refuses a history read for another company than the session's", async () => {
    await withFactoryWorld(async (w) => {
      const ledgerId = await ledgerWithLine(w);
      const changed = await statement(w, ledgerId, { historyCompanyId: w.companyId + 100000 });
      expect(changed.status).toBe(409);
    });
  });

  it("refuses malformed or impossible date ranges", async () => {
    await withFactoryWorld(async (w) => {
      const ledgerId = await ledgerWithLine(w);
      const repeated = await w.agent.get(
        `/api/accounts/ledger/${ledgerId}/transactions?history=complete&historyCompanyId=${w.companyId}&startDate=2026-03-01&startDate=2026-03-02`
      );
      expect(repeated.status).toBe(400);
      expect(repeated.body.message).toBe("Invalid statement date range.");
      const reversed = await statement(w, ledgerId, { startDate: "2026-03-31", endDate: "2026-03-01" });
      expect(reversed.status).toBe(400);
      expect(typeof reversed.body.message).toBe("string");
    });
  });

  it("keeps company-wide history from point-of-sale users", async () => {
    await withFactoryWorld(async (w) => {
      const ledgerId = await ledgerWithLine(w);
      await w.setRole("POS");
      const pos = await statement(w, ledgerId);
      expect(pos.status).toBe(403);
    });
  });

  it("refuses the history to a user whose report fields hide balances or amounts", async () => {
    await withFactoryWorld(async (w) => {
      const ledgerId = await ledgerWithLine(w);
      await w.setRole("Manager");
      expect((await statement(w, ledgerId)).status).toBe(200);
      for (const hidden of ["accounts_balances", "voucher_amounts"]) {
        await w.q(`UPDATE users SET hidden_erp_cost_fields = $1 WHERE id = $2`, [[hidden], w.userId]);
        const restricted = await statement(w, ledgerId);
        expect(restricted.status).toBe(403);
        expect(restricted.body.message).toBe("Account statement amounts are restricted.");
      }
    });
  });
});
