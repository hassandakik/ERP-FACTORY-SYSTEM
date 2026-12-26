/**
 * FX agent EUR wallet lifecycle against real PostgreSQL rows:
 * activation from a USD agent ledger, USD -> EUR conversion, partial and final
 * EUR settlements to a USD ledger beneficiary, idempotent replay, the
 * book-vs-wallet reconciliation and the generic voucher edit/reversal/retirement lock.
 *
 * The wallet tables are part of the migrated schema the test database is built from.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import { toMoney } from "../server/lib/money";
import { getPartyBalance } from "../server/services/accounting/balances/ledgerBalanceEngine";
import { postFactoryVoucherTx } from "../server/services/factory/factory-voucher-posting/factoryVoucherPosting";
import { loadFactorySupplierLedgerViews } from "../server/services/factory/suppliers/balance/factorySupplierLedger";
import { assertVoucherEditableTx } from "../server/services/accounting/voucherCorrection";
import { retireVouchersTx } from "../server/services/accounting/voucher-retirement/voucherRetirement";
import { FX_AGENT_VOUCHER_LOCKED_MESSAGE } from "../server/services/accounting/shared/fxAgentVoucherLock";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "fxagentwallet";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let agentAccountId: number;
let beneficiaryId: number;
let walletId: number;

async function ledgerAccount(code: string, name: string, type: string, opening: string) {
  const result = await pool.query<{ id: number }>(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
     VALUES ($1, $2, $3, $4, $5, 'Dr') RETURNING id`,
    [ctx.companyId, `${PREFIX}-${code}`, `${PREFIX} ${name}`, type, opening]
  );
  return result.rows[0].id;
}

async function bookUsd(accountId: number) {
  const balance = await getPartyBalance(db, { kind: "ledger", companyId: ctx.companyId, id: accountId });
  return toMoney(balance?.historicalBaseClosing ?? 0);
}

async function voucherTotals(voucherId: number) {
  const result = await pool.query<{ debit: string; credit: string }>(
    `SELECT COALESCE(SUM(debit_amount), 0)::text AS debit, COALESCE(SUM(credit_amount), 0)::text AS credit
       FROM voucher_entries WHERE voucher_id = $1`,
    [voucherId]
  );
  return result.rows[0];
}

async function walletSnapshot() {
  const response = await agent.get("/api/factory/fx-agent-wallets");
  expect(response.status, response.text).toBe(200);
  return response.body.wallets.find((w: { wallet: { id: number } }) => w.wallet.id === walletId);
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app) as ReturnType<typeof request.agent>;
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status} ${login.text}`);
  const selected = await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
  if (selected.status !== 200) throw new Error(`set-company failed: ${selected.status} ${selected.text}`);

  agentAccountId = await ledgerAccount("AGENT", "Ramadan FX", "Asset", "10000");
  beneficiaryId = await ledgerAccount("BENEF", "USD Beneficiary", "Asset", "0");
}, 120_000);

afterAll(async () => {
  if (ctx) {
    const cid = ctx.companyId;
    await pool
      .query(`DELETE FROM factory_fx_agent_wallet_operations WHERE company_id = $1`, [cid])
      .catch(() => undefined);
    await pool.query(`DELETE FROM factory_fx_agent_wallets WHERE company_id = $1`, [cid]).catch(() => undefined);
    await cleanupTestData(PREFIX);
  }
  closeTestServer();
}, 120_000);

describe("FX agent EUR wallet lifecycle", () => {
  it("POST /api/factory/fx-agent-wallets activates only with explicit USD confirmation and captures the USD book balance", async () => {
    const unconfirmed = await agent.post("/api/factory/fx-agent-wallets").send({ ledgerAccountId: agentAccountId });
    expect(unconfirmed.status).toBe(400);

    const created = await agent
      .post("/api/factory/fx-agent-wallets")
      .send({ ledgerAccountId: agentAccountId, confirmUsdSource: true });
    expect(created.status, created.text).toBe(201);
    expect(created.body.openingUsd).toBe("10000.000000");
    walletId = created.body.walletId;

    const again = await agent
      .post("/api/factory/fx-agent-wallets")
      .send({ ledgerAccountId: agentAccountId, confirmUsdSource: true });
    expect(again.status).toBe(400);
  });

  it("POST /api/factory/fx-agent-wallets/:id/fund-eur rejects ambiguous funding without changing the balance", async () => {
    const before = await bookUsd(agentAccountId);
    const body = { usd: "100", eur: "90", requestKey: `${PREFIX}-ambiguous-funding` };
    for (const input of [body, { ...body, sourceId: beneficiaryId, voucherId: 1 }]) {
      const response = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/fund-eur`).send(input);
      expect(response.status, response.text).toBe(400);
    }
    expect((await bookUsd(agentAccountId)).eq(before)).toBe(true);
  });

  it("POST /api/factory/fx-agent-wallets/:id/convert converts USD to EUR at the negotiated rate without posting a journal", async () => {
    const body = { usdAmount: "10000", rateUsdPerEur: "1.1115", requestKey: `${PREFIX}-convert-1` };
    const converted = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/convert`).send(body);
    expect(converted.status, converted.text).toBe(201);
    expect(converted.body.conversion.eur).toBe("8996.851102");

    const replay = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/convert`).send(body);
    expect(replay.status).toBe(201);
    expect(replay.body).toMatchObject({ id: converted.body.id, replayed: true });

    const overdraw = await agent
      .post(`/api/factory/fx-agent-wallets/${walletId}/convert`)
      .send({ usdAmount: "1", rateUsdPerEur: "1.1115", requestKey: `${PREFIX}-convert-2` });
    expect(overdraw.status).toBe(400);

    const snapshot = await walletSnapshot();
    expect(snapshot.state).toMatchObject({ usd: "0.000000", eur: "8996.851102", eurBookUsd: "10000.000000" });
    expect(snapshot.synchronized).toBe(true);
    expect((await bookUsd(agentAccountId)).toFixed(2)).toBe("10000.00");
  });

  let partialVoucherId: number;

  it("POST /api/factory/fx-agent-wallets/:id/settle posts a balanced partial settlement with the realized FX gain", async () => {
    const body = {
      eurAmount: "4000",
      rateUsdPerEur: "1.16",
      targetKind: "ledger",
      targetId: beneficiaryId,
      requestKey: `${PREFIX}-settle-1`,
    };
    const settled = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send(body);
    expect(settled.status, settled.text).toBe(201);
    partialVoucherId = settled.body.voucherId;
    const { quote } = settled.body;
    expect(quote.usd).toBe("4640.00");
    // 4000 / 8996.851102 of the 10000 USD basis.
    expect(toMoney(quote.bookUsd).toFixed(2)).toBe("4446.00");
    expect(toMoney(quote.gainUsd).toFixed(2)).toBe("194.00");

    const totals = await voucherTotals(partialVoucherId);
    expect(toMoney(totals.debit).eq(totals.credit)).toBe(true);
    expect(toMoney(totals.debit).toFixed(2)).toBe("4640.00");
    expect((await bookUsd(beneficiaryId)).toFixed(2)).toBe("4640.00");
    expect((await bookUsd(agentAccountId)).toFixed(2)).toBe("5554.00");

    const replay = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send(body);
    expect(replay.status).toBe(201);
    expect(replay.body).toMatchObject({ voucherId: partialVoucherId, replayed: true });
    const reusedKey = await agent
      .post(`/api/factory/fx-agent-wallets/${walletId}/settle`)
      .send({ ...body, eurAmount: "1" });
    expect(reusedKey.status).toBe(400);

    const snapshot = await walletSnapshot();
    expect(snapshot.state.eur).toBe("4996.851102");
    expect(snapshot.synchronized).toBe(true);
  });

  it("blocks generic edit, reversal and retirement of the settlement voucher", async () => {
    await expect(
      db.transaction((tx) => assertVoucherEditableTx(tx, partialVoucherId, { companyId: ctx.companyId }))
    ).rejects.toMatchObject({ code: "FX_AGENT_VOUCHER_LOCKED" });
    await expect(
      db.transaction((tx) =>
        retireVouchersTx(tx, { companyId: ctx.companyId, voucherIds: [partialVoucherId], reason: "test" })
      )
    ).rejects.toThrow(FX_AGENT_VOUCHER_LOCKED_MESSAGE);
  });

  it("refuses to pay the agent's own ledger and overdrawing the EUR wallet", async () => {
    const own = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send({
      eurAmount: "1",
      rateUsdPerEur: "1.1",
      targetKind: "ledger",
      targetId: agentAccountId,
      requestKey: `${PREFIX}-settle-own`,
    });
    expect(own.status).toBe(400);
    const overdraw = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send({
      eurAmount: "5000",
      rateUsdPerEur: "1.1",
      targetKind: "ledger",
      targetId: beneficiaryId,
      requestKey: `${PREFIX}-settle-over`,
    });
    expect(overdraw.status).toBe(400);
  });

  it("depletes the final EUR with the remaining book basis and a realized loss", async () => {
    const settled = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send({
      eurAmount: "4996.851102",
      rateUsdPerEur: "1.10",
      targetKind: "ledger",
      targetId: beneficiaryId,
      requestKey: `${PREFIX}-settle-2`,
    });
    expect(settled.status, settled.text).toBe(201);
    expect(settled.body.quote.usd).toBe("5496.54");
    expect(toMoney(settled.body.quote.gainUsd).toFixed(2)).toBe("-57.46");

    const totals = await voucherTotals(settled.body.voucherId);
    expect(toMoney(totals.debit).eq(totals.credit)).toBe(true);

    expect((await bookUsd(agentAccountId)).abs().lte("0.01")).toBe(true);
    const snapshot = await walletSnapshot();
    expect(snapshot.state).toMatchObject({ usd: "0.000000", eur: "0.000000", eurBookUsd: "0.000000" });
    expect(snapshot.synchronized).toBe(true);
  });

  it("deleting an older FX payout from Daybook restores EUR and removes its USD legs even after a later payout", async () => {
    const cancelled = await agent.delete(`/api/factory/daybook/entry/-${partialVoucherId}/void`);
    expect(cancelled.status, cancelled.text).toBe(200);
    expect(cancelled.body.fxPaymentCancelled).toBe(true);
    const retired = await pool.query<{ deleted_at: Date | null }>(
      `SELECT deleted_at FROM vouchers WHERE id = $1 AND company_id = $2`,
      [partialVoucherId, ctx.companyId]
    );
    expect(retired.rows[0]?.deleted_at).not.toBeNull();
    expect(await voucherTotals(partialVoucherId)).toMatchObject({
      debit: expect.any(String),
      credit: expect.any(String),
    });

    const movement = await pool.query(
      `SELECT id FROM factory_fx_agent_wallet_operations WHERE company_id = $1 AND voucher_id = $2`,
      [ctx.companyId, partialVoucherId]
    );
    expect(movement.rows).toHaveLength(0);

    const snapshot = await walletSnapshot();
    expect(snapshot.state.eur).toBe("4000.000000");
    expect(snapshot.synchronized).toBe(true);
    expect((await bookUsd(beneficiaryId)).toFixed(2)).toBe("5496.54");
    expect((await bookUsd(agentAccountId)).toFixed(2)).toBe("4446.00");
    const statement = await agent.get(`/api/factory/fx-agent-wallets/${walletId}/statement`);
    expect(statement.status, statement.text).toBe(200);
    expect(statement.body.rows.some((row: { voucherId: number }) => row.voucherId === partialVoucherId)).toBe(false);

    // Second attempt cannot resurrect or reapply the cancellation.
    expect((await agent.delete(`/api/factory/daybook/entry/-${partialVoucherId}/void`)).status).toBe(404);
  });

  it("deleting a Payment voucher restores EUR, the beneficiary and realized FX without changing the original conversion", async () => {
    const before = await walletSnapshot();
    const beneficiaryBefore = (await bookUsd(beneficiaryId)).toFixed(2);
    const agentBefore = (await bookUsd(agentAccountId)).toFixed(2);
    const payment = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send({
      paymentVoucher: true,
      usdAmount: "111.55",
      rateUsdPerEur: "1.1155",
      targetKind: "ledger",
      targetId: beneficiaryId,
      requestKey: `${PREFIX}-cancel-payment`,
    });
    expect(payment.status, payment.text).toBe(201);
    expect((await walletSnapshot()).state.eur).not.toBe(before.state.eur);

    const removed = await agent.delete(`/api/vouchers/${payment.body.voucherId}`);
    expect(removed.status, removed.text).toBe(200);
    const after = await walletSnapshot();
    expect(after.state).toEqual(before.state);
    expect(after.synchronized).toBe(true);
    expect((await bookUsd(beneficiaryId)).toFixed(2)).toBe(beneficiaryBefore);
    expect((await bookUsd(agentAccountId)).toFixed(2)).toBe(agentBefore);
    const posted = await pool.query(`SELECT deleted_at FROM vouchers WHERE id = $1`, [payment.body.voucherId]);
    expect(posted.rows[0]?.deleted_at).not.toBeNull();
    const operations = await pool.query(
      `SELECT id FROM factory_fx_agent_wallet_operations WHERE company_id = $1 AND voucher_id = $2`,
      [ctx.companyId, payment.body.voucherId]
    );
    expect(operations.rows).toHaveLength(0);
  });

  it("POST /api/factory/fx-agent-wallets/:id/reverse-conversion restores unused USD and refuses settled EUR", async () => {
    const reversalAccount = await ledgerAccount("REVERSAL", "FX reversal", "Asset", "1000");
    const activation = await agent.post("/api/factory/fx-agent-wallets").send({
      ledgerAccountId: reversalAccount,
      confirmUsdSource: true,
    });
    expect(activation.status, activation.text).toBe(201);
    const wid = activation.body.walletId;
    const initial = await agent.post(`/api/factory/fx-agent-wallets/${wid}/convert`).send({
      usdAmount: "1000",
      rateUsdPerEur: "1.25",
      requestKey: `${PREFIX}-reversal-convert1`,
    });
    expect(initial.status, initial.text).toBe(201);
    const conversions = await agent.get(`/api/factory/fx-agent-wallets/${wid}/conversions`);
    expect(conversions.status).toBe(200);
    expect(conversions.body.conversions[0]).toMatchObject({
      id: initial.body.id,
      reversed: false,
      hasLaterSettlement: false,
    });

    const reason = {
      conversionId: initial.body.id,
      reason: "Wrong conversion confirmed by agent",
      requestKey: `${PREFIX}-reverse-convert1`,
    };
    const reversed = await agent.post(`/api/factory/fx-agent-wallets/${wid}/reverse-conversion`).send(reason);
    expect(reversed.status, reversed.text).toBe(201);
    expect(reversed.body).toMatchObject({
      restoredUsd: "1000.000000",
      deductedEur: "800.000000",
      replayed: false,
    });
    const current = await agent.get("/api/factory/fx-agent-wallets");
    expect(current.status).toBe(200);
    const wallet = current.body.wallets.find((w: { wallet: { id: number } }) => w.wallet.id === wid);
    expect(wallet.state).toMatchObject({ usd: "1000.000000", eur: "0.000000", eurBookUsd: "0.000000" });
    expect(wallet.synchronized).toBe(true);
    expect((await bookUsd(reversalAccount)).toFixed(2)).toBe("1000.00");
    const replay = await agent.post(`/api/factory/fx-agent-wallets/${wid}/reverse-conversion`).send(reason);
    expect(replay.status).toBe(201);
    expect(replay.body).toMatchObject({ id: reversed.body.id, replayed: true });
    const alteredReason = await agent.post(`/api/factory/fx-agent-wallets/${wid}/reverse-conversion`).send({
      ...reason,
      reason: "Changed audit reason",
    });
    expect(alteredReason.status).toBe(400);
    const double = await agent.post(`/api/factory/fx-agent-wallets/${wid}/reverse-conversion`).send({
      ...reason,
      requestKey: `${PREFIX}-reverse-duplicate`,
    });
    expect(double.status).toBe(400);

    const next = await agent.post(`/api/factory/fx-agent-wallets/${wid}/convert`).send({
      usdAmount: "500",
      rateUsdPerEur: "1.25",
      requestKey: `${PREFIX}-reversal-convert2`,
    });
    expect(next.status, next.text).toBe(201);
    const paid = await agent.post(`/api/factory/fx-agent-wallets/${wid}/settle`).send({
      eurAmount: "100",
      rateUsdPerEur: "1.25",
      targetKind: "ledger",
      targetId: beneficiaryId,
      requestKey: `${PREFIX}-reversal-settle`,
    });
    expect(paid.status, paid.text).toBe(201);
    const forbidden = await agent.post(`/api/factory/fx-agent-wallets/${wid}/reverse-conversion`).send({
      conversionId: next.body.id,
      reason: "Cannot undo spent EUR",
      requestKey: `${PREFIX}-reverse-spent`,
    });
    expect(forbidden.status).toBe(400);
    expect(forbidden.body.message).toMatch(/paid out/i);
  });

  it("pays an existing EUR factory supplier payable directly in EUR without a negotiated rate", async () => {
    const date = new Date().toISOString().slice(0, 10);
    const supplier = await pool.query<{ id: number }>(
      `INSERT INTO factory_suppliers (company_id, name, opening_balance, is_active)
       VALUES ($1, $2, '0', true) RETURNING id`,
      [ctx.companyId, `${PREFIX} EUR Supplier`]
    );
    const supplierId = supplier.rows[0].id;
    const accrual = await ledgerAccount("EUR-ACCRUAL", "EUR accrual", "Asset", "0");
    await db.transaction(async (tx) => {
      await postFactoryVoucherTx(tx, {
        companyId: ctx.companyId,
        voucherType: "Journal",
        voucherDate: date,
        currency: "EUR",
        fxRateToUsd: "1.15",
        description: "EUR supplier payable for direct FX wallet payment test",
        source: { sourceType: "test-fx-agent-eur-accrual", sourceId: `${PREFIX}-eur-payable` },
        lines: [
          { ledgerAccountId: accrual, debit: "1000.00" },
          { factorySupplierId: supplierId, credit: "1000.00" },
        ],
      });
    });
    const payAgentAccountId = await ledgerAccount("EUR-WALLET", "Native EUR wallet", "Asset", "1333.80");
    const activation = await agent.post("/api/factory/fx-agent-wallets").send({
      ledgerAccountId: payAgentAccountId,
      confirmUsdSource: true,
    });
    expect(activation.status, activation.text).toBe(201);
    const eurWalletId = activation.body.walletId;
    const converted = await agent.post(`/api/factory/fx-agent-wallets/${eurWalletId}/convert`).send({
      usdAmount: "1333.80",
      rateUsdPerEur: "1.1115",
      requestKey: `${PREFIX}-eur-convert`,
    });
    expect(converted.status, converted.text).toBe(201);

    const body = {
      paymentVoucher: true,
      targetCurrency: "EUR",
      eurAmount: "250.00",
      targetKind: "factorySupplier",
      targetId: supplierId,
      requestKey: `${PREFIX}-eur-direct-payment`,
    };
    const posted = await agent.post(`/api/factory/fx-agent-wallets/${eurWalletId}/settle`).send(body);
    expect(posted.status, posted.text).toBe(201);
    expect(posted.body.quote).toMatchObject({
      eur: "250.000000",
      targetCurrency: "EUR",
      gainUsd: "0.000000",
    });
    const totals = await voucherTotals(posted.body.voucherId);
    expect(toMoney(totals.debit).eq(totals.credit)).toBe(true);

    const entries = await pool.query<{ transaction_currency: string; amount: string }>(
      `SELECT transaction_currency, transaction_debit_amount::text AS amount
       FROM voucher_entries WHERE voucher_id = $1 AND factory_supplier_id = $2`,
      [posted.body.voucherId, supplierId]
    );
    expect(entries.rows).toHaveLength(1);
    expect(entries.rows[0].transaction_currency).toBe("EUR");
    expect(toMoney(entries.rows[0].amount).eq("250")).toBe(true);
    const supplierView = (await loadFactorySupplierLedgerViews(db, ctx.companyId, { ids: [supplierId] })).get(
      supplierId
    );
    expect(supplierView?.nativeBalances.find((x) => x.currencyCode === "EUR")?.balance).toBe("750.00");
    const walletResult = await agent.get("/api/factory/fx-agent-wallets");
    const eurWallet = walletResult.body.wallets.find((x: { wallet: { id: number } }) => x.wallet.id === eurWalletId);
    expect(eurWallet.state.eur).toBe("950.000000");
    expect(eurWallet.synchronized).toBe(true);

    const replay = await agent.post(`/api/factory/fx-agent-wallets/${eurWalletId}/settle`).send(body);
    expect(replay.status, replay.text).toBe(201);
    expect(replay.body).toMatchObject({ voucherId: posted.body.voucherId, replayed: true });

    const wrongTarget = await agent.post(`/api/factory/fx-agent-wallets/${eurWalletId}/settle`).send({
      ...body,
      targetKind: "ledger",
      targetId: accrual,
      requestKey: `${PREFIX}-eur-wrong-target`,
    });
    expect(wrongTarget.status).toBe(400);

    // The normal Payment voucher delete action must roll back BOTH native EUR
    // balances and the historical USD book postings, not strand a paid wallet.
    const cancelled = await agent.delete(`/api/vouchers/${posted.body.voucherId}`);
    expect(cancelled.status, cancelled.text).toBe(200);
    const restored = (await loadFactorySupplierLedgerViews(db, ctx.companyId, { ids: [supplierId] })).get(supplierId);
    expect(restored?.nativeBalances.find((x) => x.currencyCode === "EUR")?.balance).toBe("1000.00");
    const walletsAfterDelete = await agent.get("/api/factory/fx-agent-wallets");
    const restoredWallet = walletsAfterDelete.body.wallets.find(
      (x: { wallet: { id: number } }) => x.wallet.id === eurWalletId
    );
    expect(restoredWallet.state.eur).toBe("1200.000000");
    expect(restoredWallet.synchronized).toBe(true);
    const stillLinked = await pool.query(
      `SELECT id FROM factory_fx_agent_wallet_operations WHERE company_id = $1 AND voucher_id = $2`,
      [ctx.companyId, posted.body.voucherId]
    );
    expect(stillLinked.rows).toHaveLength(0);

    const advance = await agent.post(`/api/factory/fx-agent-wallets/${eurWalletId}/settle`).send({
      ...body,
      eurAmount: "1100.00",
      requestKey: `${PREFIX}-eur-advance`,
    });
    expect(advance.status, advance.text).toBe(201);
    const advanceTotals = await voucherTotals(advance.body.voucherId);
    expect(toMoney(advanceTotals.debit).eq(advanceTotals.credit)).toBe(true);
    const advanceView = (await loadFactorySupplierLedgerViews(db, ctx.companyId, { ids: [supplierId] })).get(
      supplierId
    );
    expect(advanceView?.nativeBalances.find((x) => x.currencyCode === "EUR")?.balance).toBe("-100.00");
    const afterAdvance = await agent.get("/api/factory/fx-agent-wallets");
    const advanceWallet = afterAdvance.body.wallets.find(
      (x: { wallet: { id: number } }) => x.wallet.id === eurWalletId
    );
    expect(advanceWallet.state.eur).toBe("100.000000");
    expect(advanceWallet.synchronized).toBe(true);
    const reverseAdvance = await agent.delete(`/api/vouchers/${advance.body.voucherId}`);
    expect(reverseAdvance.status, reverseAdvance.text).toBe(200);
    const reversedView = (await loadFactorySupplierLedgerViews(db, ctx.companyId, { ids: [supplierId] })).get(
      supplierId
    );
    expect(reversedView?.nativeBalances.find((x) => x.currencyCode === "EUR")?.balance).toBe("1000.00");

    const fresh = await pool.query<{ id: number }>(
      `INSERT INTO factory_suppliers (company_id, name, opening_balance, is_active)
       VALUES ($1, $2, '0', true) RETURNING id`,
      [ctx.companyId, `${PREFIX} Advance Supplier`]
    );
    const freshId = fresh.rows[0].id;
    const eligibility = await agent.get(`/api/factory/suppliers/${freshId}/balance?fxEurPayout=true`);
    expect(eligibility.status, eligibility.text).toBe(200);
    expect(eligibility.body.fxEurPayable).toMatchObject({
      basis: "native-ledger",
      eligible: true,
      balance: "0.00",
    });
    const first = await agent.post(`/api/factory/fx-agent-wallets/${eurWalletId}/settle`).send({
      ...body,
      targetId: freshId,
      eurAmount: "200.00",
      requestKey: `${PREFIX}-first-advance`,
    });
    expect(first.status, first.text).toBe(201);
    expect(first.body.quote.gainUsd).toBe("0.000000");
    const more = await agent.post(`/api/factory/fx-agent-wallets/${eurWalletId}/settle`).send({
      ...body,
      targetId: freshId,
      eurAmount: "100.00",
      requestKey: `${PREFIX}-more-advance`,
    });
    expect(more.status, more.text).toBe(201);
    const freshView = (await loadFactorySupplierLedgerViews(db, ctx.companyId, { ids: [freshId] })).get(freshId);
    expect(freshView?.nativeBalances.find((x) => x.currencyCode === "EUR")?.balance).toBe("-300.00");
    const moreTotals = await voucherTotals(more.body.voucherId);
    expect(toMoney(moreTotals.debit).eq(moreTotals.credit)).toBe(true);
    const currentWallets = await agent.get("/api/factory/fx-agent-wallets");
    const currentWallet = currentWallets.body.wallets.find(
      (x: { wallet: { id: number } }) => x.wallet.id === eurWalletId
    );
    expect(currentWallet.state.eur).toBe("900.000000");
    expect(currentWallet.synchronized).toBe(true);
    expect((await agent.delete(`/api/vouchers/${more.body.voucherId}`)).status).toBe(200);
    expect((await agent.delete(`/api/vouchers/${first.body.voucherId}`)).status).toBe(200);
  });

  it("uses a broker's Parties EUR pool including OTW for direct wallet payments and reverses cleanly", async () => {
    // The broker's EUR exposure is operational (linked OTW containers), not
    // a posted EUR credit on the broker's own GL account.
    const broker = await pool.query<{ id: number }>(
      `INSERT INTO factory_suppliers (company_id, name, opening_balance, is_active, is_broker)
       VALUES ($1, $2, '0', true, true) RETURNING id`,
      [ctx.companyId, `${PREFIX} EUR Broker`]
    );
    const brokerId = broker.rows[0].id;
    const linked = await pool.query<{ id: number }>(
      `INSERT INTO factory_suppliers (company_id, name, parent_id, is_active)
       VALUES ($1, $2, $3, true) RETURNING id`,
      [ctx.companyId, `${PREFIX} Linked EUR`, brokerId]
    );
    await pool.query(
      `INSERT INTO factory_containers
        (company_id, container_number, supplier_id, currency_code, fx_rate_to_usd,
         fx_rate_confirmed, fx_rate_source, rate_per_kg, total_kg, actual_received_kg,
         status, arrival_date, duty_status, freight, other_charges, commission_amount)
       VALUES ($1, $2, $3, 'EUR', '1.11', true, 'manual',
         '1', '3000', '3000', 'IN_TRANSIT', '2026-06-08', 'NONE', '0', '0', '0')`,
      [ctx.companyId, `${PREFIX}-EUR-OTW`, linked.rows[0].id]
    );

    const balanceResponse = await agent.get(`/api/factory/suppliers/${brokerId}/balance?fxEurPayout=true`);
    expect(balanceResponse.status, balanceResponse.text).toBe(200);
    expect(
      balanceResponse.body.nativeBalances.find((x: { currencyCode: string }) => x.currencyCode === "EUR")
    ).toBeUndefined();
    expect(balanceResponse.body.fxEurPayable).toMatchObject({
      basis: "broker-statement",
      currencyCode: "EUR",
      includeOtw: true,
      balance: "3000.00",
      eligible: true,
    });
    const before = await agent.get(`/api/factory/suppliers/${brokerId}/broker-statement?includeOtw=true`);
    expect(before.status, before.text).toBe(200);
    expect(before.body.currencyLedgers.find((x: { currencyCode: string }) => x.currencyCode === "EUR").netBalance).toBe(
      "3000.00"
    );

    const agentAccount = await ledgerAccount("BROKER-EUR-AGENT", "Broker EUR payout", "Asset", "1111.50");
    const activated = await agent.post("/api/factory/fx-agent-wallets").send({
      ledgerAccountId: agentAccount,
      confirmUsdSource: true,
    });
    expect(activated.status, activated.text).toBe(201);
    const agentWalletId = activated.body.walletId;
    const converted = await agent.post(`/api/factory/fx-agent-wallets/${agentWalletId}/convert`).send({
      usdAmount: "1111.50",
      rateUsdPerEur: "1.1115",
      requestKey: `${PREFIX}-broker-eur-convert`,
    });
    expect(converted.status, converted.text).toBe(201);

    const payload = {
      paymentVoucher: true,
      targetCurrency: "EUR",
      eurAmount: "200.00",
      targetKind: "factorySupplier",
      targetId: brokerId,
      requestKey: `${PREFIX}-broker-eur-payment`,
    };
    const paid = await agent.post(`/api/factory/fx-agent-wallets/${agentWalletId}/settle`).send(payload);
    expect(paid.status, paid.text).toBe(201);
    expect(paid.body.quote).toMatchObject({ eur: "200.000000", targetCurrency: "EUR", gainUsd: "0.000000" });
    const after = await agent.get(`/api/factory/suppliers/${brokerId}/balance?fxEurPayout=true`);
    expect(after.body.fxEurPayable.balance).toBe("2800.00");
    const brokerStatement = await agent.get(`/api/factory/suppliers/${brokerId}/broker-statement?includeOtw=true`);
    expect(
      brokerStatement.body.currencyLedgers.find((x: { currencyCode: string }) => x.currencyCode === "EUR").netBalance
    ).toBe("2800.00");
    const wallets = await agent.get("/api/factory/fx-agent-wallets");
    const current = wallets.body.wallets.find((x: { wallet: { id: number } }) => x.wallet.id === agentWalletId);
    expect(current.state.eur).toBe("800.000000");
    expect(current.synchronized).toBe(true);

    const exceeds = await agent.post(`/api/factory/fx-agent-wallets/${agentWalletId}/settle`).send({
      ...payload,
      eurAmount: "2800.01",
      requestKey: `${PREFIX}-broker-eur-overpay`,
    });
    expect(exceeds.status).toBe(400);

    const cancelled = await agent.delete(`/api/vouchers/${paid.body.voucherId}`);
    expect(cancelled.status, cancelled.text).toBe(200);
    const restored = await agent.get(`/api/factory/suppliers/${brokerId}/balance?fxEurPayout=true`);
    expect(restored.body.fxEurPayable.balance).toBe("3000.00");
    const restoredWallets = await agent.get("/api/factory/fx-agent-wallets");
    const restoredWallet = restoredWallets.body.wallets.find(
      (x: { wallet: { id: number } }) => x.wallet.id === agentWalletId
    );
    expect(restoredWallet.state.eur).toBe("1000.000000");
    expect(restoredWallet.synchronized).toBe(true);
  });

  it("refuses further operations once ordinary journals drift the agent ledger", async () => {
    await pool.query(`UPDATE ledger_accounts SET opening_balance = '10100' WHERE id = $1`, [agentAccountId]);
    const snapshot = await walletSnapshot();
    expect(snapshot.synchronized).toBe(false);
    const blocked = await agent.post(`/api/factory/fx-agent-wallets/${walletId}/convert`).send({
      usdAmount: "50",
      rateUsdPerEur: "1.1",
      requestKey: `${PREFIX}-convert-drift`,
    });
    expect(blocked.status).toBe(400);
  });
});
