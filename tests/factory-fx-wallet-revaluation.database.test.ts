import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "../server/db";
import { getPartyBalance } from "../server/services/accounting/balances/ledgerBalanceEngine";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { FACTORY_WALLET_REVALUATION_SOURCE } from "../server/services/factory/factory-fx-wallet-revaluation-plan/factoryFxWalletRevaluationPlan";
import { assertVoucherEditableTx } from "../server/services/accounting/voucherCorrection";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = "fxwalletreval";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let walletId: number;
let walletLedgerId: number;
let beneficiaryId: number;
let date: string;

async function ledger(code: string, opening: string) {
  const result = await pool.query<{ id: number }>(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
     VALUES ($1, $2::varchar, $2::text, 'Asset', $3, 'Dr') RETURNING id`,
    [ctx.companyId, `${PREFIX}-${code}`, opening]
  );
  return result.rows[0].id;
}

async function saveRate(rate: string) {
  const response = await agent.post("/api/factory/fx-rates").send({
    currencyCode: "EUR",
    rateToUsd: rate,
    effectiveDate: date,
  });
  expect(response.status, response.text).toBe(200);
}

async function snapshot() {
  const response = await agent.get("/api/factory/fx-agent-wallets").query({ asOf: date });
  expect(response.status, response.text).toBe(200);
  return response.body.wallets.find((w: { wallet: { id: number } }) => w.wallet.id === walletId);
}

async function postedClosing() {
  const result = await getPartyBalance(db, {
    companyId: ctx.companyId,
    kind: "ledger",
    id: walletLedgerId,
    asOf: date,
  });
  return result?.closing;
}

async function journals() {
  const result = await pool.query<{
    id: number;
    active: boolean;
    delta: string;
    native_debit: string;
    native_credit: string;
  }>(
    `SELECT v.id, v.deleted_at IS NULL AS active,
       (ve.debit_amount - ve.credit_amount)::text AS delta,
       ve.transaction_debit_amount::text AS native_debit, ve.transaction_credit_amount::text AS native_credit
     FROM vouchers v JOIN accounting_posting_requests p ON p.voucher_id = v.id AND p.company_id = v.company_id
     JOIN voucher_entries ve ON ve.voucher_id = v.id
     WHERE v.company_id = $1 AND p.source_type = $2 AND ve.ledger_account_id = $3
       AND ve.rate_convention = 'BASE_ONLY_REVALUATION'
     ORDER BY v.id`,
    [ctx.companyId, FACTORY_WALLET_REVALUATION_SOURCE, walletLedgerId]
  );
  return result.rows;
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [ctx.companyId]);
  agent = request.agent(ctx.app) as ReturnType<typeof request.agent>;
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  expect(login.status, login.text).toBe(200);
  const selected = await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
  expect(selected.status, selected.text).toBe(200);
  date = await companyBusinessDate(ctx.companyId);
  agent.set("X-Client-Date", date); // as the browser does
  walletLedgerId = await ledger("EUR", "100");
  beneficiaryId = await ledger("BENEF", "0");
  const created = await agent.post("/api/factory/fx-agent-wallets").send({
    ledgerAccountId: walletLedgerId,
    confirmUsdSource: true,
    date,
  });
  expect(created.status, created.text).toBe(201);
  walletId = created.body.walletId;
  const conversion = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/convert`).send({
    usdAmount: "100",
    rateUsdPerEur: "1",
    requestKey: `${PREFIX}-convert`,
    date,
  });
  expect(conversion.status, conversion.text).toBe(201);
}, 120_000);

afterAll(async () => {
  if (ctx) {
    await pool.query("DELETE FROM factory_fx_agent_wallet_operations WHERE company_id = $1", [ctx.companyId]);
    await pool.query("DELETE FROM factory_fx_agent_wallets WHERE company_id = $1", [ctx.companyId]);
    await cleanupTestData(PREFIX);
  }
  closeTestServer();
}, 120_000);

describe("Factory USD-only wallet revaluation lifecycle", () => {
  it("replaces same-day vouchers on a rate round trip, preserves native EUR, and releases revaluation on settlement", async () => {
    const nativeBefore = (await snapshot()).state;
    expect(nativeBefore.eur).toBe("100.000000");
    for (const [rate, target, adjustment] of [
      ["1.12", "112.00", 12],
      ["1.13", "113.00", 13],
      ["1.12", "112.00", 12],
    ]) {
      await saveRate(rate as string);
      expect(await postedClosing()).toBe(target);
      const wallet = await snapshot();
      expect(wallet.state).toEqual(nativeBefore);
      expect(wallet.synchronized).toBe(true);
      expect(wallet.currentUsd).toBe(target);
      const active = (await journals()).filter((v) => v.active);
      expect(active).toHaveLength(1);
      expect(Number(active[0].delta)).toBe(adjustment);
      expect(Number(active[0].native_debit)).toBe(0);
      expect(Number(active[0].native_credit)).toBe(0);
    }
    expect(await journals()).toHaveLength(3);
    const live = defined(
      (await journals()).find((v) => v.active),
      "active journal"
    );
    await saveRate("1.12");
    expect(await journals()).toHaveLength(3);
    await expect(
      db.transaction((tx) => assertVoucherEditableTx(tx, live.id, { companyId: ctx.companyId }))
    ).resolves.not.toThrow();

    const report = await agent.get("/api/factory/net-position").query({ asOf: date });
    expect(report.status, report.text).toBe(200);
    expect(report.body.fxAgentWallets.find((w: { accountId: number }) => w.accountId === walletLedgerId)).toMatchObject(
      { currentUsd: "112.00", synchronized: true }
    );
    expect(Number(report.body.walletFxGain)).toBe(0);
    expect(Number(report.body.walletFxLoss)).toBe(0);

    const partial = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send({
      eurAmount: "40",
      rateUsdPerEur: "1.15",
      targetKind: "ledger",
      targetId: beneficiaryId,
      requestKey: `${PREFIX}-partial`,
      date,
    });
    expect(partial.status, partial.text).toBe(201);
    expect((await snapshot()).state.eur).toBe("60.000000");
    expect((await snapshot()).synchronized).toBe(true);
    expect(await postedClosing()).toBe("67.20");
    expect(Number((await journals()).find((v) => v.active)?.delta)).toBe(7.2);

    const full = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send({
      eurAmount: "60",
      rateUsdPerEur: "1.12",
      targetKind: "ledger",
      targetId: beneficiaryId,
      requestKey: `${PREFIX}-full`,
      date,
    });
    expect(full.status, full.text).toBe(201);
    expect((await snapshot()).state.eur).toBe("0.000000");
    expect((await snapshot()).synchronized).toBe(true);
    expect(await postedClosing()).toBe("0.00");
    expect((await journals()).filter((v) => v.active)).toHaveLength(0);
  });
});
