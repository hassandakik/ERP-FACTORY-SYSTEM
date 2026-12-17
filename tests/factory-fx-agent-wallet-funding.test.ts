/**
 * USD -> EUR wallet funding (POST /api/factory/fx-agent-wallets/:id/fund-eur ->
 * server/services/factory/fxAgentWalletFunding.ts) against real PostgreSQL rows
 * in a rolled-back factory world: a new USD Payment from a source ledger, linking
 * an existing exact USD transfer into the wallet, replay by request key or
 * voucher, and every wallet, payment, source, date, role and company refusal.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { postFactoryVoucherTx } from "../server/services/factory/factory-voucher-posting/factoryVoucherPosting";
import { ledger, today } from "./helpers/fxWalletDraftWorld";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

interface FundingWorld {
  walletLedgerId: number;
  walletId: number;
  sourceId: number;
}

let keySeq = 0;
const key = (w: FactoryWorld) => `${w.tag}-fund-${++keySeq}`;

function daysAgo(days: number) {
  const date = new Date(`${today()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

async function fundingWorld(w: FactoryWorld): Promise<FundingWorld> {
  const walletLedgerId = await ledger(w, "AG", "1000");
  const sourceId = await ledger(w, "SRC", "5000");
  const activated = await w.agent
    .post("/api/factory/fx-agent-wallets")
    .send({ ledgerAccountId: walletLedgerId, confirmUsdSource: true });
  expect(activated.status, activated.text).toBe(201);
  return { walletLedgerId, walletId: Number(activated.body.walletId), sourceId };
}

const fund = (w: FactoryWorld, walletId: number, body: Record<string, unknown>, agent = w.agent) =>
  agent.post(`/api/factory/fx-agent-wallets/${walletId}/fund-eur`).send(body);

async function expectRefused(
  w: FactoryWorld,
  walletId: number,
  body: Record<string, unknown>,
  message: string | RegExp
) {
  const before = await operationCount(w);
  const res = await fund(w, walletId, body);
  expect(res.status, res.text).toBe(400);
  expect(res.body.message).toMatch(message);
  expect(await operationCount(w)).toBe(before);
}

async function operationCount(w: FactoryWorld) {
  const [row] = await w.q<{ n: number }>(
    `SELECT count(*)::int AS n FROM factory_fx_agent_wallet_operations WHERE company_id = $1`,
    [w.companyId]
  );
  return Number(row.n);
}

async function lines(w: FactoryWorld, voucherId: number) {
  const rows = await w.q<{ ledger_account_id: number; debit: string; credit: string; currency: string }>(
    `SELECT ledger_account_id, debit_amount::text AS debit, credit_amount::text AS credit,
            transaction_currency AS currency
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC`,
    [voucherId]
  );
  return rows.map((row) => [Number(row.ledger_account_id), Number(row.debit), Number(row.credit), row.currency]);
}

async function walletSynchronized(w: FactoryWorld, walletId: number) {
  const res = await w.agent.get("/api/factory/fx-agent-wallets");
  expect(res.status, res.text).toBe(200);
  const found = res.body.wallets.find((row: { wallet: { id: number } }) => row.wallet.id === walletId);
  return { synchronized: Boolean(found.synchronized), eur: String(found.state.eur) };
}

/** A posted USD Payment moving `usd` from the source ledger into the wallet ledger. */
async function usdTransfer(w: FactoryWorld, world: FundingWorld, usd: string, voucherDate = today(), type = "Payment") {
  const posted = await db.transaction((tx) =>
    postFactoryVoucherTx(tx, {
      companyId: w.companyId,
      voucherType: type,
      voucherDate,
      currency: "USD",
      description: "USD transfer to the FX agent",
      source: { sourceType: "test-fx-funding-transfer", sourceId: key(w) },
      lines: [
        { ledgerAccountId: world.walletLedgerId, debit: usd },
        { ledgerAccountId: world.sourceId, credit: usd },
      ],
    })
  );
  return posted.voucher.id;
}

describe("FX agent wallet EUR funding with a new USD payment", () => {
  it("posts one balanced USD Payment, records the operation and replays the same request key", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const body = { usd: "1100", eur: "1000", sourceId: world.sourceId, requestKey: key(w) };
      const res = await fund(w, world.walletId, body);
      expect(res.status, res.text).toBe(201);
      expect(res.body.replayed).toBe(false);
      expect(await lines(w, res.body.voucherId)).toEqual([
        [world.walletLedgerId, 1100, 0, "USD"],
        [world.sourceId, 0, 1100, "USD"],
      ]);
      const [op] = await w.q<Record<string, string>>(
        `SELECT kind, source_amount::text AS usd, target_amount::text AS eur, rate_usd_per_eur::text AS rate,
                voucher_id, effective_date::text AS date, created_by
           FROM factory_fx_agent_wallet_operations WHERE id = $1 AND company_id = $2`,
        [res.body.id, w.companyId]
      );
      expect(op).toMatchObject({ kind: "USD_TO_EUR", usd: "1100.000000", eur: "1000.000000", date: today() });
      expect(Number(op.rate)).toBe(1.1);
      expect(Number(op.voucher_id)).toBe(res.body.voucherId);
      expect(op.created_by).toBe(w.username);
      expect(await walletSynchronized(w, world.walletId)).toEqual({ synchronized: true, eur: "1000.000000" });

      const replay = await fund(w, world.walletId, body);
      expect(replay.status, replay.text).toBe(201);
      expect(replay.body).toEqual({ id: res.body.id, voucherId: res.body.voucherId, replayed: true });
      expect(await operationCount(w)).toBe(1);
      await expectRefused(w, world.walletId, { ...body, usd: "1200" }, /already linked to another wallet operation/);
    }));

  it("validates amounts, the source/payment choice and the request key", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const base = { usd: "1100", eur: "1000", sourceId: world.sourceId, requestKey: key(w) };
      await expectRefused(w, world.walletId, { ...base, usd: "0" }, /Positive USD and EUR amounts/);
      await expectRefused(w, world.walletId, { ...base, eur: "0.00" }, /Positive USD and EUR amounts/);
      await expectRefused(w, world.walletId, { ...base, usd: "-5" }, /.+/);
      await expectRefused(w, world.walletId, { ...base, voucherId: 1 }, /.+/);
      await expectRefused(w, world.walletId, { usd: "1", eur: "1", requestKey: key(w) }, /.+/);
      await expectRefused(w, world.walletId, { ...base, requestKey: "bad key" }, /.+/);
    }));

  it("refuses a missing or not yet active wallet", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const body = { usd: "10", eur: "9", sourceId: world.sourceId, requestKey: key(w) };
      await expectRefused(w, world.walletId + 100_000, body, /FX wallet not found/);
      await w.q(`UPDATE factory_fx_agent_wallets SET activated_on = $1::date + 5 WHERE id = $2`, [
        today(),
        world.walletId,
      ]);
      await expectRefused(w, world.walletId, body, /FX wallet inactive/);
    }));

  it("refuses a source that is the wallet, another wallet, inactive or not USD", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const body = (sourceId: number) => ({ usd: "10", eur: "9", sourceId, requestKey: key(w) });
      const separate = /Choose an active, separate USD ledger source/;
      await expectRefused(w, world.walletId, body(world.walletLedgerId), separate);

      const otherWalletLedger = await ledger(w, "AG2", "50");
      const other = await w.agent
        .post("/api/factory/fx-agent-wallets")
        .send({ ledgerAccountId: otherWalletLedger, confirmUsdSource: true });
      expect(other.status, other.text).toBe(201);
      await expectRefused(w, world.walletId, body(otherWalletLedger), separate);

      const inactive = await ledger(w, "OFF", "100");
      await w.q(`UPDATE ledger_accounts SET active = FALSE WHERE id = $1`, [inactive]);
      await expectRefused(w, world.walletId, body(inactive), separate);

      const euro = await ledger(w, "EURSRC", "100");
      await w.q(`UPDATE ledger_accounts SET opening_balance_currency = 'EUR' WHERE id = $1`, [euro]);
      await expectRefused(w, world.walletId, body(euro), separate);
    }));

  it("refuses a new payment while an unmatched USD movement is waiting", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      await usdTransfer(w, world, "550");
      await expectRefused(
        w,
        world.walletId,
        { usd: "10", eur: "9", sourceId: world.sourceId, requestKey: key(w) },
        /Reconcile the existing unmatched ledger movement first/
      );
    }));
});

describe("FX agent wallet EUR funding from an existing USD payment", () => {
  it("links the exact unmatched transfer without posting and replays by voucher", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const voucherId = await usdTransfer(w, world, "550");
      expect((await walletSynchronized(w, world.walletId)).synchronized).toBe(false);
      const vouchersBefore = await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [w.companyId]);
      const body = { usd: "550", eur: "500", voucherId, requestKey: key(w) };
      const res = await fund(w, world.walletId, body);
      expect(res.status, res.text).toBe(201);
      expect(res.body).toMatchObject({ voucherId, replayed: false });
      expect(await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [w.companyId])).toHaveLength(
        vouchersBefore.length
      );
      expect(await walletSynchronized(w, world.walletId)).toEqual({ synchronized: true, eur: "500.000000" });

      const replay = await fund(w, world.walletId, { ...body, requestKey: key(w) });
      expect(replay.status, replay.text).toBe(201);
      expect(replay.body).toEqual({ id: res.body.id, voucherId, replayed: true });
      await expectRefused(
        w,
        world.walletId,
        { ...body, eur: "499", requestKey: key(w) },
        /already linked to another wallet operation/
      );
    }));

  it("refuses a voucher that is missing, not a USD Payment or not the exact unmatched amount", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const voucherId = await usdTransfer(w, world, "550");
      const body = (extra: Record<string, unknown>) => ({ usd: "550", eur: "500", requestKey: key(w), ...extra });
      const posted = /Select an active posted USD Payment voucher/;
      await expectRefused(w, world.walletId, body({ voucherId: voucherId + 100_000 }), posted);
      await w.q(`UPDATE vouchers SET optional = TRUE WHERE id = $1`, [voucherId]);
      await expectRefused(w, world.walletId, body({ voucherId }), posted);
      await w.q(`UPDATE vouchers SET optional = FALSE WHERE id = $1`, [voucherId]);
      const exact = /Voucher must be the exact unmatched USD transfer/;
      await expectRefused(w, world.walletId, body({ voucherId, usd: "500" }), exact);
      const legs = await w.q<{ id: number }>(`SELECT id FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`, [
        voucherId,
      ]);
      expect(legs).toHaveLength(2);
      await w.q(`UPDATE voucher_entries SET transaction_currency = 'EUR' WHERE voucher_id = $1`, [voucherId]);
      await expectRefused(w, world.walletId, body({ voucherId }), exact);
    }));

  it("refuses a payment dated outside the wallet period or before a later operation", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const voucherId = await usdTransfer(w, world, "550");
      await w.q(`UPDATE vouchers SET effective_date = voucher_date - 1 WHERE id = $1`, [voucherId]);
      await expectRefused(
        w,
        world.walletId,
        { usd: "550", eur: "500", voucherId, requestKey: key(w) },
        /Payment date is outside the eligible wallet period/
      );
      await w.q(`UPDATE vouchers SET effective_date = NULL WHERE id = $1`, [voucherId]);
      const linked = await fund(w, world.walletId, { usd: "550", eur: "500", voucherId, requestKey: key(w) });
      expect(linked.status, linked.text).toBe(201);

      await w.q(`UPDATE factory_fx_agent_wallets SET activated_on = $1 WHERE id = $2`, [daysAgo(10), world.walletId]);
      const earlier = await usdTransfer(w, world, "40", daysAgo(5));
      await expectRefused(
        w,
        world.walletId,
        { usd: "40", eur: "36", voucherId: earlier, requestKey: key(w) },
        /A later wallet operation exists/
      );
    }));
});

describe("FX agent wallet EUR funding access", () => {
  it("requires a privileged role", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const clerk = await w.agentFor("Normal User");
      const res = await fund(
        w,
        world.walletId,
        { usd: "10", eur: "9", sourceId: world.sourceId, requestKey: key(w) },
        clerk
      );
      expect(res.status).toBe(403);
      expect(await operationCount(w)).toBe(0);
    }));

  it("never funds another company's wallet or uses another company's source ledger", () =>
    withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}B`]
      );
      const foreignSource = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
         VALUES ($1, $2, 'Other company cash', 'Asset', '900', 'Dr') RETURNING id`,
        [otherCompany, `${w.tag}FS`]
      );
      await expectRefused(
        w,
        world.walletId,
        { usd: "10", eur: "9", sourceId: foreignSource, requestKey: key(w) },
        /Choose an active, separate USD ledger source/
      );

      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        w.userId,
        otherCompany,
      ]);
      const switched = await w.agent.post("/api/auth/set-company").send({ companyId: otherCompany });
      expect(switched.status, switched.text).toBe(200);
      const res = await fund(w, world.walletId, { usd: "10", eur: "9", sourceId: foreignSource, requestKey: key(w) });
      expect(res.status, res.text).toBe(400);
      expect(res.body.message).toBe("FX wallet not found");
      const [row] = await w.q<{ n: number }>(
        `SELECT count(*)::int AS n FROM factory_fx_agent_wallet_operations WHERE wallet_id = $1`,
        [world.walletId]
      );
      expect(Number(row.n)).toBe(0);
    }));
});
