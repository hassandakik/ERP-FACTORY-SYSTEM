/**
 * Reclassifying an existing independent Properties receipt to the linked
 * company receivable (PATCH /api/vouchers/:id/payment-receipt ->
 * server/services/intercompany/reclassifyExistingReceiptTx.ts) over real HTTP
 * inside one rolled-back transaction. Only the credit account may change; the
 * cash line, amount, dates, notes and voucher count stay as they were, and
 * every refusal leaves the receipt untouched.
 */
import type { PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { withRolledBackPool } from "./helpers/routedPoolClient";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";

const PASSWORD = "ic-receipt-reclass-123";
let loginSeq = 0;
let requestSeq = 0;

type Ctx = IntercompanyTradeWorld & {
  agent: ReturnType<typeof request.agent>;
  cashId: number;
  incomeId: number;
  voucherId: number;
};

async function signIn(world: IntercompanyTradeWorld, userId: string, companyId: number) {
  const bcrypt = await import("bcryptjs");
  const [user] = await world.q<{ username: string }>(
    `UPDATE users SET password = $2 WHERE id = $1 RETURNING username`,
    [userId, await bcrypt.hash(PASSWORD, 4)]
  );
  const agent = request.agent(await rolledBackApp());
  loginSeq += 1;
  const login = await agent
    .post("/api/auth/login")
    .set("X-Forwarded-For", `10.79.${(loginSeq >> 8) & 255}.${loginSeq & 255}`)
    .send({ username: user.username, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login failed: ${login.status} ${login.text}`);
  const set = await agent.post("/api/auth/set-company").send({ companyId });
  if (set.status !== 200) throw new Error(`set-company failed: ${set.status} ${set.text}`);
  return agent;
}

/** An ordinary receipt: Properties cash debit, unlinked income credit. */
function original(cashId: number, entries: { accountType: string; accountId: number; amount: string }[]) {
  requestSeq += 1;
  return {
    voucherType: "Receipt",
    voucherDate: "2026-06-15",
    currency: "USD",
    notes: "Tenant deposit",
    paymentAccountType: "ledger",
    paymentAccountId: cashId,
    entries,
    clientRequestId: `reclass-original-${process.pid}-${requestSeq}`,
  };
}

async function postReceipt(
  agent: ReturnType<typeof request.agent>,
  cashId: number,
  entries: { accountType: string; accountId: number; amount: string }[]
) {
  const res = await agent.post("/api/vouchers/payment-receipt").send(original(cashId, entries));
  if (res.status !== 200) throw new Error(`receipt failed: ${res.status} ${res.text}`);
  return Number(res.body.voucher.id);
}

function inWorld(work: (ctx: Ctx) => Promise<void>) {
  return withRolledBackPool(async (client: PoolClient) => {
    const world = await createIntercompanyTradeWorld(client);
    const cashId = await world.ledger(world.sourceCompanyId, "LOCALCASH", "Cash");
    const incomeId = await world.ledger(world.sourceCompanyId, "RENTINC", "Income");
    const agent = await signIn(world, world.userId, world.sourceCompanyId);
    const voucherId = await postReceipt(agent, cashId, [
      { accountType: "ledger", accountId: incomeId, amount: "300.00" },
    ]);
    await work({ ...world, agent, cashId, incomeId, voucherId });
  });
}

/** The correction request: same receipt, credit account replaced by the mapped receivable. */
function correction(ctx: Ctx, extra: Record<string, unknown> = {}) {
  return {
    ...original(ctx.cashId, [
      { accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "300.00" },
    ]),
    ...extra,
  };
}

async function lines(ctx: Ctx, voucherId = ctx.voucherId) {
  const rows = await ctx.q<{ ledger_account_id: number; debit: string; credit: string }>(
    `SELECT ledger_account_id, debit_amount::text AS debit, credit_amount::text AS credit
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC, id`,
    [voucherId]
  );
  return rows.map((row) => [Number(row.ledger_account_id), Number(row.debit), Number(row.credit)]);
}

async function voucherCount(ctx: Ctx) {
  const [row] = await ctx.q<{ n: number }>(
    `SELECT count(*)::int AS n FROM vouchers WHERE company_id IN ($1, $2) AND deleted_at IS NULL`,
    [ctx.sourceCompanyId, ctx.destinationCompanyId]
  );
  return Number(row.n);
}

const patch = (ctx: Ctx, data: object, agent = ctx.agent, voucherId = ctx.voucherId) =>
  agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send(data);

async function expectUnchanged(ctx: Ctx, data: object, status = 409, code = "IC_VOUCHER_EDIT") {
  const before = await lines(ctx);
  const count = await voucherCount(ctx);
  const res = await patch(ctx, data);
  expect(res.status, res.text).toBe(status);
  expect(res.body.code).toBe(code);
  expect(await lines(ctx)).toEqual(before);
  expect(await voucherCount(ctx)).toBe(count);
}

describe("existing receipt reclassification", () => {
  it("moves only the credit line to the linked receivable, audits it and replays as a no-op", () =>
    inWorld(async (ctx) => {
      const receivable = ctx.accounts.sourceReceivableAccountId;
      const count = await voucherCount(ctx);
      const res = await patch(ctx, correction(ctx));
      expect(res.status, res.text).toBe(200);
      expect(res.body.voucher.id).toBe(ctx.voucherId);
      expect(res.body.whatsapp).toEqual({ prompt: false });
      expect(await lines(ctx)).toEqual([
        [ctx.cashId, 300, 0],
        [receivable, 0, 300],
      ]);
      expect(await voucherCount(ctx)).toBe(count);
      const audit = await ctx.q<{ reason: string; company_id: number }>(
        `SELECT reason, company_id FROM audit_log WHERE table_name = 'vouchers' AND record_id = $1 AND action = 'update'`,
        [ctx.voucherId]
      );
      expect(audit).toHaveLength(1);
      expect(audit[0].reason).toMatch(/^Reclassify existing independent receipt/);
      expect(Number(audit[0].company_id)).toBe(ctx.sourceCompanyId);

      const again = await patch(ctx, correction(ctx));
      expect(again.status, again.text).toBe(200);
      expect(await lines(ctx)).toEqual([
        [ctx.cashId, 300, 0],
        [receivable, 0, 300],
      ]);
      const audits = await ctx.q(
        `SELECT id FROM audit_log WHERE table_name = 'vouchers' AND record_id = $1 AND action = 'update'`,
        [ctx.voucherId]
      );
      expect(audits).toHaveLength(1);
    }));

  it("refuses any change to the cash account, amount, dates or notes", () =>
    inWorld(async (ctx) => {
      const otherCash = await ctx.ledger(ctx.sourceCompanyId, "CASH2", "Cash");
      await expectUnchanged(ctx, correction(ctx, { paymentAccountId: otherCash }));
      await expectUnchanged(
        ctx,
        correction(ctx, {
          entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "299.00" }],
        })
      );
      await expectUnchanged(ctx, correction(ctx, { voucherDate: "2026-06-16" }));
      await expectUnchanged(ctx, correction(ctx, { effectiveDate: "2026-06-20" }));
      await expectUnchanged(ctx, correction(ctx, { notes: "Changed notes" }));
    }));

  it("refuses requests that are not a plain single-entry USD cash receipt", () =>
    inWorld(async (ctx) => {
      await expectUnchanged(ctx, correction(ctx, { currency: "EUR" }));
      await expectUnchanged(ctx, correction(ctx, { optional: true }));
      const bankId = await ctx.one(
        `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, active)
         VALUES ($1, $2, 'Main', 'Bank', '001', TRUE) RETURNING id`,
        [ctx.sourceCompanyId, `${ctx.tag}BK`]
      );
      await expectUnchanged(ctx, correction(ctx, { paymentAccountType: "bank", paymentAccountId: bankId }));
    }));

  it("refuses a receipt with more than two lines or one linked to a transfer", () =>
    inWorld(async (ctx) => {
      const otherIncome = await ctx.ledger(ctx.sourceCompanyId, "OTHERINC", "Income");
      const split = await postReceipt(ctx.agent, ctx.cashId, [
        { accountType: "ledger", accountId: ctx.incomeId, amount: "200.00" },
        { accountType: "ledger", accountId: otherIncome, amount: "100.00" },
      ]);
      const splitBefore = await lines(ctx, split);
      const res = await patch(ctx, correction(ctx), ctx.agent, split);
      expect(res.status, res.text).toBe(409);
      expect(res.body.code).toBe("IC_VOUCHER_EDIT");
      expect(await lines(ctx, split)).toEqual(splitBefore);

      await ctx.q(
        `INSERT INTO inter_company_transfers (from_company_id, to_company_id, from_ledger_account_id, to_ledger_account_id,
           amount, transfer_date, transfer_type, from_voucher_id)
         VALUES ($1, $2, $3, $4, 300, '2026-06-15', 'cash', $5)`,
        [
          ctx.sourceCompanyId,
          ctx.destinationCompanyId,
          ctx.cashId,
          ctx.accounts.destinationPayableAccountId,
          ctx.voucherId,
        ]
      );
      await expectUnchanged(ctx, correction(ctx));
    }));

  it("refuses a receivable that is not an active postable non-cash ledger", () =>
    inWorld(async (ctx) => {
      const receivable = ctx.accounts.sourceReceivableAccountId;
      await ctx.q(`UPDATE ledger_accounts SET account_type = 'Bank' WHERE id = $1`, [receivable]);
      await expectUnchanged(ctx, correction(ctx));
      await ctx.q(`UPDATE ledger_accounts SET account_type = 'Asset', active = FALSE WHERE id = $1`, [receivable]);
      await expectUnchanged(ctx, correction(ctx));
    }));

  it("refuses moving a receipt whose credit account is mapped to another relationship", () =>
    inWorld(async (ctx) => {
      const third = await ctx.company("X", "erp");
      await ctx.q(
        `INSERT INTO intercompany_relationship_policies (source_company_id, destination_company_id, relationship_type,
           trade_enabled, base_currency, source_receivable_account_id)
         VALUES ($1, $2, 'container_trade', FALSE, 'USD', $3)`,
        [ctx.sourceCompanyId, third, ctx.incomeId]
      );
      await expectUnchanged(ctx, correction(ctx));
    }));

  it("refuses a disabled relationship and a non-privileged Properties role", () =>
    inWorld(async (ctx) => {
      await ctx.q(`UPDATE intercompany_relationship_policies SET trade_enabled = FALSE WHERE id = $1`, [
        ctx.relationshipId,
      ]);
      await expectUnchanged(ctx, correction(ctx), 409, "IC_VOUCHER_PAIR_DISABLED");
      await ctx.q(`UPDATE intercompany_relationship_policies SET trade_enabled = TRUE WHERE id = $1`, [
        ctx.relationshipId,
      ]);
      await ctx.q(`UPDATE user_company_roles SET role = 'Accountant' WHERE user_id = $1 AND company_id = $2`, [
        ctx.userId,
        ctx.sourceCompanyId,
      ]);
      for (const key of ["mod_accounting", "page_vouchers"]) {
        await ctx.q(
          `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, 'Accountant', $2, TRUE)
           ON CONFLICT (company_id, role, feature_key) DO UPDATE SET enabled = TRUE`,
          [ctx.sourceCompanyId, key]
        );
      }
      await expectUnchanged(ctx, correction(ctx));
    }));

  it("never edits another company's receipt", () =>
    inWorld(async (ctx) => {
      const erpAgent = await signIn(ctx, ctx.userId, ctx.destinationCompanyId);
      const erpCash = await ctx.ledger(ctx.destinationCompanyId, "ERPCASH", "Cash");
      const erpIncome = await ctx.ledger(ctx.destinationCompanyId, "ERPINC", "Income");
      const foreign = await postReceipt(erpAgent, erpCash, [
        { accountType: "ledger", accountId: erpIncome, amount: "300.00" },
      ]);
      const before = await lines(ctx, foreign);
      const res = await patch(ctx, correction(ctx, { paymentAccountId: erpCash }), ctx.agent, foreign);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(await lines(ctx, foreign)).toEqual(before);
    }));
});
