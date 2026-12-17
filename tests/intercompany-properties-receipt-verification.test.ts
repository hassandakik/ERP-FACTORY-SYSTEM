/**
 * Properties-only receipt verification (server/routes/vouchers/verifyPropertiesReceipt.ts
 * and server/services/intercompany/propertiesReceiptAccounts.ts) over real HTTP inside
 * one rolled-back transaction: a Properties Owner records a local receipt against the
 * linked receivable into a Cash ledger or a bank account, and every account, company
 * type, role and company-scope refusal leaves no voucher behind.
 */
import type { PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { withRolledBackPool } from "./helpers/routedPoolClient";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";

const PASSWORD = "ic-properties-receipt-123";
const URL = "/api/vouchers/payment-receipt";
let loginSeq = 0;

type Ctx = IntercompanyTradeWorld & {
  agent: ReturnType<typeof request.agent>;
  cashId: number;
  bankId: number;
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
    .set("X-Forwarded-For", `10.78.${(loginSeq >> 8) & 255}.${loginSeq & 255}`)
    .send({ username: user.username, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login failed: ${login.status} ${login.text}`);
  const set = await agent.post("/api/auth/set-company").send({ companyId });
  if (set.status !== 200) throw new Error(`set-company failed: ${set.status} ${set.text}`);
  return agent;
}

function inWorld(work: (ctx: Ctx) => Promise<void>) {
  return withRolledBackPool(async (client: PoolClient) => {
    const world = await createIntercompanyTradeWorld(client);
    const cashId = await world.ledger(world.sourceCompanyId, "LOCALCASH", "Cash");
    const bankId = await world.one(
      `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, active)
       VALUES ($1, $2, 'Main', 'Bank', '001', TRUE) RETURNING id`,
      [world.sourceCompanyId, `${world.tag}BK`]
    );
    const agent = await signIn(world, world.userId, world.sourceCompanyId);
    await work({ ...world, agent, cashId, bankId });
  });
}

let requestSeq = 0;
function body(ctx: Ctx, extra: Record<string, unknown> = {}) {
  requestSeq += 1;
  return {
    voucherType: "Receipt",
    voucherDate: "2026-06-15",
    currency: "USD",
    paymentAccountType: "ledger",
    paymentAccountId: ctx.cashId,
    entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "250.00" }],
    localReceiptId: ctx.relationshipId,
    clientRequestId: `props-${ctx.tag}-${requestSeq}`,
    ...extra,
  };
}

async function voucherCount(ctx: Ctx, companyId = ctx.sourceCompanyId) {
  const [row] = await ctx.q<{ n: number }>(
    `SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL`,
    [companyId]
  );
  return Number(row.n);
}

async function expectRefused(ctx: Ctx, data: object, status = 422, code = "IC_LOCAL_RECEIPT") {
  const before = await voucherCount(ctx);
  const res = await ctx.agent.post(URL).send(data);
  expect(res.status, res.text).toBe(status);
  expect(res.body.code).toBe(code);
  expect(await voucherCount(ctx)).toBe(before);
}

async function postedLines(ctx: Ctx, voucherId: number) {
  return ctx.q<{ ledger_account_id: number | null; bank_account_id: number | null; debit: string; credit: string }>(
    `SELECT ledger_account_id, bank_account_id, debit_amount::text AS debit, credit_amount::text AS credit
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC`,
    [voucherId]
  );
}

describe("Properties receipt verification", () => {
  it("posts one local receipt into a Properties Cash ledger and nothing in the linked company", () =>
    inWorld(async (ctx) => {
      const destinationBefore = await voucherCount(ctx, ctx.destinationCompanyId);
      const res = await ctx.agent.post(URL).send(body(ctx));
      expect(res.status, res.text).toBe(200);
      const lines = await postedLines(ctx, res.body.voucher.id);
      expect(lines.map((line) => [line.ledger_account_id, Number(line.debit), Number(line.credit)])).toEqual([
        [ctx.cashId, 250, 0],
        [ctx.accounts.sourceReceivableAccountId, 0, 250],
      ]);
      expect(await voucherCount(ctx, ctx.destinationCompanyId)).toBe(destinationBefore);
    }));

  it("posts into an active Properties bank account", () =>
    inWorld(async (ctx) => {
      const res = await ctx.agent
        .post(URL)
        .send(body(ctx, { paymentAccountType: "bank", paymentAccountId: ctx.bankId }));
      expect(res.status, res.text).toBe(200);
      const lines = await postedLines(ctx, res.body.voucher.id);
      expect(lines.map((line) => [line.bank_account_id, Number(line.debit), Number(line.credit)])).toEqual([
        [ctx.bankId, 250, 0],
        [null, 0, 250],
      ]);
    }));

  it("refuses a company that is no longer a Properties company", () =>
    inWorld(async (ctx) => {
      await ctx.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [ctx.sourceCompanyId]);
      await expectRefused(ctx, body(ctx));
    }));

  it("refuses a receivable that is a Cash or Bank ledger, or inactive", () =>
    inWorld(async (ctx) => {
      const receivable = ctx.accounts.sourceReceivableAccountId;
      await ctx.q(`UPDATE ledger_accounts SET account_type = 'Bank' WHERE id = $1`, [receivable]);
      await expectRefused(ctx, body(ctx));
      await ctx.q(`UPDATE ledger_accounts SET account_type = 'Asset', active = FALSE WHERE id = $1`, [receivable]);
      await expectRefused(ctx, body(ctx));
    }));

  it("refuses a payment ledger that is not an active Cash ledger", () =>
    inWorld(async (ctx) => {
      const expense = await ctx.ledger(ctx.sourceCompanyId, "EXP", "Expense");
      await expectRefused(ctx, body(ctx, { paymentAccountId: expense }));
      await ctx.q(`UPDATE ledger_accounts SET deleted_at = now() WHERE id = $1`, [ctx.cashId]);
      await expectRefused(ctx, body(ctx));
    }));

  it("refuses an inactive or deleted bank account", () =>
    inWorld(async (ctx) => {
      const bank = { paymentAccountType: "bank", paymentAccountId: ctx.bankId };
      await ctx.q(`UPDATE bank_accounts SET active = FALSE WHERE id = $1`, [ctx.bankId]);
      await expectRefused(ctx, body(ctx, bank));
      await ctx.q(`UPDATE bank_accounts SET active = TRUE, deleted_at = now() WHERE id = $1`, [ctx.bankId]);
      await expectRefused(ctx, body(ctx, bank));
    }));

  it("refuses malformed requests before reading accounts", () =>
    inWorld(async (ctx) => {
      await expectRefused(ctx, body(ctx, { optional: true }));
      await expectRefused(ctx, body(ctx, { paymentAccountType: "customer" }), 422, "IC_VOUCHER_CASH_REQUIRED");
      await expectRefused(ctx, body(ctx, { clientRequestId: "bad id" }));
      const two = [
        { accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "1.00" },
        { accountType: "ledger", accountId: ctx.accounts.sourceSalesAccountId, amount: "1.00" },
      ];
      const mixed = await ctx.agent.post(URL).send(body(ctx, { entries: two }));
      expect(mixed.status).toBe(422);
    }));

  it("requires a privileged role in the Properties company", () =>
    inWorld(async (ctx) => {
      await ctx.q(`UPDATE user_company_roles SET role = 'Normal User' WHERE user_id = $1 AND company_id = $2`, [
        ctx.userId,
        ctx.sourceCompanyId,
      ]);
      // The ordinary voucher module grant alone does not satisfy the Properties finance check.
      for (const key of ["mod_accounting", "page_vouchers"]) {
        await ctx.q(
          `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, 'Normal User', $2, TRUE)
           ON CONFLICT (company_id, role, feature_key) DO UPDATE SET enabled = TRUE`,
          [ctx.sourceCompanyId, key]
        );
      }
      await expectRefused(ctx, body(ctx), 403, "IC_LOCAL_RECEIPT_ACCESS");
    }));

  it("refuses cash ledgers and bank accounts owned by the linked company", () =>
    inWorld(async (ctx) => {
      const foreignCash = await ctx.ledger(ctx.destinationCompanyId, "ERPCASH", "Cash");
      await expectRefused(ctx, body(ctx, { paymentAccountId: foreignCash }));
      const foreignBank = await ctx.one(
        `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, active)
         VALUES ($1, $2, 'ERP', 'Bank', '002', TRUE) RETURNING id`,
        [ctx.destinationCompanyId, `${ctx.tag}EB`]
      );
      await expectRefused(ctx, body(ctx, { paymentAccountType: "bank", paymentAccountId: foreignBank }));
    }));

  it("refuses the receipt from the linked company's session", () =>
    inWorld(async (ctx) => {
      const agent = await signIn(ctx, ctx.userId, ctx.destinationCompanyId);
      const cash = await ctx.ledger(ctx.destinationCompanyId, "ERPCASH", "Cash");
      const before = await voucherCount(ctx, ctx.destinationCompanyId);
      const res = await agent.post(URL).send(body(ctx, { paymentAccountId: cash }));
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(await voucherCount(ctx, ctx.destinationCompanyId)).toBe(before);
    }));
});
