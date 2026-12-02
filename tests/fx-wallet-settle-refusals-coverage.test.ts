/**
 * Refusals of POST /api/factory/fx-agent-wallets/:id/settle
 * (server/routes/factory/createFxAgentSettlementHandlers.ts), each against a
 * wallet holding EUR 1000 and a supplier owed EUR 1000.
 *
 * Pinned: a draft id is only accepted for a direct EUR payment and must still
 * match the wallet, supplier, amount and date; unknown wallets, amounts that
 * round to nothing, imprecise USD payouts, inactive or EUR-less beneficiaries
 * and dates before activation are refused - and every refusal leaves the
 * wallet EUR, vouchers and wallet operations unchanged.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { createDraft, fxDraftWorld, ledgerState, type FxDraftWorld } from "./helpers/fxWalletDraftWorld";

let seq = 0;
function settle(w: FactoryWorld, world: FxDraftWorld, body: Record<string, unknown>, walletId = world.walletId) {
  seq += 1;
  return w.agent.post(`/api/factory/fx-agent-wallets/${walletId}/settle`).send({
    paymentVoucher: true,
    targetCurrency: "EUR",
    eurAmount: "100.00",
    targetKind: "factorySupplier",
    targetId: world.supplierId,
    requestKey: `${w.tag}-refused-${seq}`,
    ...body,
  });
}

async function expectRefused(
  w: FactoryWorld,
  world: FxDraftWorld,
  cases: [Record<string, unknown>, RegExp, number?][]
) {
  const before = await ledgerState(w);
  for (const [body, message, walletId] of cases) {
    const res = await settle(w, world, body, walletId);
    expect(res.status, JSON.stringify(body)).toBe(400);
    expect(res.body.message, JSON.stringify(body)).toMatch(message);
  }
  expect(await ledgerState(w)).toEqual(before);
}

describe("FX wallet settlement refusals", () => {
  it("refuses malformed draft ids and drafts on a non-direct-EUR payment", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      await expectRefused(w, world, [
        [{ draftVoucherId: "draft" }, /Invalid FX settlement parameters/],
        [{ draftVoucherId: 0 }, /Invalid FX settlement parameters/],
        [{ draftVoucherId: 5, paymentVoucher: false }, /Invalid FX settlement parameters/],
        [
          { draftVoucherId: 5, targetCurrency: "USD", usdAmount: "10.00", rateUsdPerEur: "1.25" },
          /Invalid FX settlement parameters/,
        ],
      ]);
    });
  });

  it("refuses a draft that no longer matches its settlement", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world, "100.00");
      const [posted] = await w.q(
        `SELECT voucher_id AS id FROM voucher_entries WHERE ledger_account_id = $1 ORDER BY id LIMIT 1`,
        [world.accrualId]
      );
      await expectRefused(w, world, [
        // Not Optional (the posted EUR accrual journal).
        [{ draftVoucherId: posted.id }, /no longer eligible to finalize/],
        [{ draftVoucherId: draftId, date: "2020-01-01" }, /no longer eligible to finalize/],
        [{ draftVoucherId: draftId + 1000 }, /no longer eligible to finalize/],
        [{ draftVoucherId: draftId, eurAmount: "90.00" }, /entries no longer match/],
      ]);
      const [draft] = await w.q(`SELECT optional, deleted_at FROM vouchers WHERE id = $1`, [draftId]);
      expect(draft).toMatchObject({ optional: true, deleted_at: null });
    });
  });

  it("refuses unknown wallets, amounts that round to nothing and imprecise USD payouts", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const usd = { targetCurrency: "USD", targetKind: "ledger", targetId: world.accrualId };
      await expectRefused(w, world, [
        [{}, /FX agent wallet not found/, world.walletId + 1000],
        [{ ...usd, usdAmount: "0.01", rateUsdPerEur: "99999999" }, /too small/],
        [{ ...usd, usdAmount: "10.00", rateUsdPerEur: "7000000" }, /cannot be paid precisely/],
      ]);
    });
  });

  it("refuses inactive beneficiaries, suppliers and brokers without EUR, and dates before activation", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const plain = await w.one(
        `INSERT INTO factory_suppliers (company_id, name, opening_balance, is_active) VALUES ($1, $2, '0', true) RETURNING id`,
        [w.companyId, `${w.tag} No EUR`]
      );
      const broker = await w.one(
        `INSERT INTO factory_suppliers (company_id, name, opening_balance, is_active, is_broker)
         VALUES ($1, $2, '0', true, true) RETURNING id`,
        [w.companyId, `${w.tag} Broker`]
      );
      const inactive = await w.one(
        `INSERT INTO factory_suppliers (company_id, name, opening_balance, is_active) VALUES ($1, $2, '0', false) RETURNING id`,
        [w.companyId, `${w.tag} Gone`]
      );
      await w.q(`UPDATE factory_fx_agent_wallets SET activated_on = CURRENT_DATE WHERE id = $1`, [world.walletId]);
      await expectRefused(w, world, [
        [{ targetId: inactive }, /Beneficiary is not active/],
        [{ targetId: plain }, /no confirmed native EUR payable/],
        [{ targetId: broker }, /broker has no positive EUR settlement balance/],
        [{ eurAmount: "1000.01" }, /exceeds the supplier EUR balance \(1000/],
        [{ date: "2020-01-01" }, /not active on this date/],
      ]);
    });
  });

  it("refuses a wallet whose ledger moved outside the wallet", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      await w.q(`UPDATE ledger_accounts SET opening_balance = 1200 WHERE id = $1`, [world.walletLedgerId]);
      await expectRefused(w, world, [[{}, /Ledger changed outside FX wallet/]]);
    });
  });
});
