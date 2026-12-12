/**
 * An FX agent wallet holding EUR 1000 (bought with USD 1111.50) and a factory
 * supplier owed EUR 1000, inside a rolled-back factory world. Used by the
 * Optional EUR wallet draft suites (fxAgentPaymentSourceGuard.ts and
 * fxAgentWalletDraftLifecycle.ts).
 */
import { expect } from "vitest";

import { db } from "../../server/db";
import { postFactoryVoucherTx } from "../../server/services/factory/factory-voucher-posting/factoryVoucherPosting";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export const today = () => new Date().toISOString().slice(0, 10);

/** EUR per USD of the wallet: EUR 1000 bought for USD 1111.50. */
export const WALLET_BOOK_RATE = "0.8996851102";

export interface FxDraftWorld {
  walletLedgerId: number;
  walletId: number;
  supplierId: number;
  accrualId: number;
}

export async function ledger(w: FactoryWorld, code: string, opening = "0") {
  return w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
     VALUES ($1, $2, $3, 'Asset', $4, 'Dr') RETURNING id`,
    [w.companyId, `${w.tag}${code}`, `FX draft ${code}`, opening]
  );
}

export async function supplierOwedEur(w: FactoryWorld, accrualId: number, name: string, eur = "1000.00") {
  const supplierId = await w.one(
    `INSERT INTO factory_suppliers (company_id, name, opening_balance, is_active) VALUES ($1, $2, '0', true) RETURNING id`,
    [w.companyId, `${w.tag} ${name}`]
  );
  await db.transaction((tx) =>
    postFactoryVoucherTx(tx, {
      companyId: w.companyId,
      voucherType: "Journal",
      voucherDate: today(),
      currency: "EUR",
      fxRateToUsd: "1.15",
      description: "EUR supplier payable",
      source: { sourceType: "test-fx-draft-accrual", sourceId: `${w.tag}-${name}` },
      lines: [
        { ledgerAccountId: accrualId, debit: eur },
        { factorySupplierId: supplierId, credit: eur },
      ],
    })
  );
  return supplierId;
}

export async function fxDraftWorld(w: FactoryWorld): Promise<FxDraftWorld> {
  const walletLedgerId = await ledger(w, "AG", "1111.50");
  const activated = await w.agent
    .post("/api/factory/fx-agent-wallets")
    .send({ ledgerAccountId: walletLedgerId, confirmUsdSource: true });
  expect(activated.status, activated.text).toBe(201);
  const walletId = Number(activated.body.walletId);
  const converted = await w.agent
    .post(`/api/factory/fx-agent-wallets/${walletId}/convert`)
    .send({ usdAmount: "1111.50", rateUsdPerEur: "1.1115", requestKey: `${w.tag}-convert` });
  expect(converted.status, converted.text).toBe(201);
  const accrualId = await ledger(w, "ACC");
  const supplierId = await supplierOwedEur(w, accrualId, "Supplier");
  return { walletLedgerId, walletId, supplierId, accrualId };
}

export function draftBody(world: FxDraftWorld, overrides: Record<string, unknown> = {}, amount = "100.00") {
  return {
    voucherType: "Payment",
    voucherDate: today(),
    paymentAccountType: "ledger",
    paymentAccountId: world.walletLedgerId,
    optional: true,
    fxWalletDraft: true,
    currency: "EUR",
    exchangeRate: WALLET_BOOK_RATE,
    entries: [{ accountType: "factorySupplier", accountId: world.supplierId, amount }],
    ...overrides,
  };
}

export async function createDraft(w: FactoryWorld, world: FxDraftWorld, amount = "100.00") {
  const res = await w.agent.post("/api/vouchers/payment-receipt").send(draftBody(world, {}, amount));
  expect(res.status, res.text).toBe(200);
  return Number(res.body.voucher.id);
}

/** Live vouchers and wallet operations of the company. */
export async function ledgerState(w: FactoryWorld) {
  const [row] = await w.q<{ vouchers: number; drafts: number; settlements: number }>(
    `SELECT (SELECT count(*)::int FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL) AS vouchers,
            (SELECT count(*)::int FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL AND optional) AS drafts,
            (SELECT count(*)::int FROM factory_fx_agent_wallet_operations
              WHERE company_id = $1 AND kind = 'EUR_SETTLEMENT') AS settlements`,
    [w.companyId]
  );
  return row;
}

/** A posted direct EUR wallet payment (Optional OFF) of `eur` to the world's supplier. */
export async function postDirectPayment(w: FactoryWorld, world: FxDraftWorld, eur = "100.00", key = "direct") {
  const res = await w.agent.post(`/api/factory/fx-agent-wallets/${world.walletId}/settle`).send({
    paymentVoucher: true,
    targetCurrency: "EUR",
    eurAmount: eur,
    targetKind: "factorySupplier",
    targetId: world.supplierId,
    requestKey: `${w.tag}-${key}`,
  });
  expect(res.status, res.text).toBe(201);
  return Number(res.body.voucherId);
}
