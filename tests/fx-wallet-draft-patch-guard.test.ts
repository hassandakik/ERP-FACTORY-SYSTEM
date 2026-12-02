/**
 * Optional on/off and edits of FX wallet EUR payments through the voucher PATCH
 * routes (guardFxWalletDraftMutation in
 * server/routes/vouchers/fxAgentPaymentSourceGuard.ts, revert in
 * server/routes/factory/fxAgentWalletDraftLifecycle.ts).
 *
 * Pinned: a draft edit keeps its wallet, one EUR supplier line and stored rate;
 * turning a draft OFF settles it (a refused settlement keeps the edited draft);
 * the generic PATCH cannot activate a draft; turning a posted direct EUR
 * payment ON restores the wallet EUR and leaves an equivalent draft; only
 * Admin/Owner/Developer may change either, and USD payouts cannot be reverted.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  createDraft,
  fxDraftWorld,
  ledgerState,
  postDirectPayment,
  today,
  type FxDraftWorld,
} from "./helpers/fxWalletDraftWorld";

function editBody(world: FxDraftWorld, optional: boolean, amount = "150.00", patch: Record<string, unknown> = {}) {
  return {
    optional,
    voucherType: "Payment",
    voucherDate: today(),
    paymentAccountType: "ledger",
    paymentAccountId: world.walletLedgerId,
    entries: [{ accountType: "factorySupplier", accountId: world.supplierId, amount }],
    ...patch,
  };
}

async function walletEur(w: Parameters<Parameters<typeof withFactoryWorld>[0]>[0], walletId: number) {
  const res = await w.agent.get("/api/factory/fx-agent-wallets");
  return res.body.wallets.find((s: { wallet: { id: number } }) => s.wallet.id === walletId).state.eur as string;
}

describe("editing an Optional EUR wallet draft", () => {
  it("refuses other roles and edits that change the wallet, the line shape or the draft currency", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world);
      const before = await ledgerState(w);
      const path = `/api/vouchers/${draftId}/payment-receipt`;

      const manager = await (await w.agentFor("Manager")).patch(path).send(editBody(world, true));
      expect(manager.status).toBe(403);

      const refusals: [Record<string, unknown>, RegExp][] = [
        [{ paymentAccountId: world.accrualId }, /keep its FX agent wallet/],
        [{ entries: [] }, /exactly one factory supplier/],
        [{ entries: [{ accountType: "ledger", accountId: world.accrualId, amount: "5" }] }, /exactly one/],
        [{ entries: [{ accountType: "factorySupplier", accountId: world.supplierId, amount: "-5" }] }, /positive/],
      ];
      for (const [patch, message] of refusals) {
        const res = await w.agent.patch(path).send(editBody(world, true, "150.00", patch));
        expect(res.status, JSON.stringify(patch)).toBe(400);
        expect(res.body).toMatchObject({ code: "FX_WALLET_DRAFT_INVALID" });
        expect(res.body.message).toMatch(message);
      }

      // A save refused downstream is returned as is and never reaches settlement.
      const unsaved = await w.agent.patch(path).send(editBody(world, false, "150.00", { voucherDate: "" }));
      expect(unsaved.status).toBeGreaterThanOrEqual(400);
      expect(unsaved.body.quote).toBeUndefined();
      const notNumeric = await w.agent.patch(`/api/vouchers/draft/optional`).send({ optional: false });
      expect(notNumeric.body.quote).toBeUndefined();

      await w.q(`UPDATE vouchers SET exchange_rate = NULL WHERE id = $1`, [draftId]);
      const noRate = await w.agent.patch(path).send(editBody(world, true));
      expect(noRate.status).toBe(400);
      expect(noRate.body.message).toMatch(/not a EUR draft/);

      const [draft] = await w.q(`SELECT total_amount::text AS total, optional FROM vouchers WHERE id = $1`, [draftId]);
      expect(draft.optional).toBe(true);
      expect(await ledgerState(w)).toEqual(before);
    });
  });

  it("keeps an Optional edit in EUR at the stored rate, then settles it when turned OFF", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world);
      const path = `/api/vouchers/${draftId}/payment-receipt`;

      const kept = await w.agent
        .patch(path)
        .send(editBody(world, true, "150.00", { currency: "USD", exchangeRate: "9" }));
      expect(kept.status, kept.text).toBe(200);
      const [edited] = await w.q(`SELECT currency, exchange_rate::text AS rate, optional FROM vouchers WHERE id = $1`, [
        draftId,
      ]);
      expect(edited).toMatchObject({ currency: "EUR", optional: true });
      expect(Number(edited.rate)).toBeCloseTo(0.89969, 4);
      expect(await walletEur(w, world.walletId)).toBe("1000.000000");

      const settled = await w.agent.patch(path).send(editBody(world, false, "200.00"));
      expect(settled.status, settled.text).toBe(201);
      expect(settled.body.quote.eur).toBe("200.000000");
      expect(await ledgerState(w)).toMatchObject({ drafts: 0, settlements: 1 });
      expect(await walletEur(w, world.walletId)).toBe("800.000000");
    });
  });

  it("keeps the edited draft Optional when its settlement is refused", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world);
      // More than the wallet's EUR 1000 (supplier advances are allowed, wallet funds are not): saved, then refused to settle.
      const res = await w.agent
        .patch(`/api/vouchers/${draftId}/payment-receipt`)
        .send(editBody(world, false, "1200.00"));
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/insufficient funds/);
      const [draft] = await w.q(`SELECT optional, deleted_at FROM vouchers WHERE id = $1`, [draftId]);
      expect(draft).toMatchObject({ optional: true, deleted_at: null });
      expect(await ledgerState(w)).toMatchObject({ drafts: 1, settlements: 0 });
      expect(await walletEur(w, world.walletId)).toBe("1000.000000");
    });
  });

  it("settles through PATCH /optional and refuses activation through the generic PATCH", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world);
      const generic = await w.agent.patch(`/api/vouchers/${draftId}`).send({ optional: false });
      expect(generic.status).toBe(409);
      expect(generic.body.code).toBe("FX_WALLET_DRAFT_REQUIRES_SETTLEMENT");
      expect(await ledgerState(w)).toMatchObject({ drafts: 1, settlements: 0 });

      const settled = await w.agent.patch(`/api/vouchers/${draftId}/optional`).send({ optional: false });
      expect(settled.status, settled.text).toBe(201);
      expect(await ledgerState(w)).toMatchObject({ drafts: 0, settlements: 1 });
    });
  });
});

describe("turning a posted direct EUR wallet payment Optional", () => {
  it("restores the wallet EUR and leaves an equivalent draft through PATCH /optional", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const paymentId = await postDirectPayment(w, world, "100.00");
      expect(await walletEur(w, world.walletId)).toBe("900.000000");

      const generic = await w.agent.patch(`/api/vouchers/${paymentId}`).send({ optional: true });
      expect(generic.body.replacedVoucherId).toBeUndefined();
      expect(await walletEur(w, world.walletId)).toBe("900.000000");

      const res = await w.agent.patch(`/api/vouchers/${paymentId}/optional`).send({ optional: true });
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ optional: true, replacedVoucherId: paymentId });
      expect(await walletEur(w, world.walletId)).toBe("1000.000000");
      const [draft] = await w.q(`SELECT optional, currency, total_amount::text AS total FROM vouchers WHERE id = $1`, [
        res.body.id,
      ]);
      expect(draft).toMatchObject({ optional: true, currency: "EUR" });
      expect(await ledgerState(w)).toMatchObject({ drafts: 1, settlements: 0 });
    });
  });

  it("saves a valid edit with the revert and reports an invalid one with the new draft id", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const first = await postDirectPayment(w, world, "100.00", "first");
      const edited = await w.agent.patch(`/api/vouchers/${first}/payment-receipt`).send(editBody(world, true, "60.00"));
      expect(edited.status, edited.text).toBe(200);
      expect(edited.body.replacedVoucherId).toBe(first);
      expect(edited.body.voucher).toMatchObject({ optional: true, currency: "EUR" });
      const [line] = await w.q(
        `SELECT transaction_debit_amount::text AS eur FROM voucher_entries
         WHERE voucher_id = $1 AND factory_supplier_id = $2`,
        [edited.body.voucher.id, world.supplierId]
      );
      expect(Number(line.eur)).toBe(60);

      const second = await postDirectPayment(w, world, "50.00", "second");
      const invalid = await w.agent
        .patch(`/api/vouchers/${second}/payment-receipt`)
        .send(editBody(world, true, "60.00", { paymentAccountId: world.accrualId }));
      expect(invalid.status).toBe(400);
      expect(invalid.body.code).toBe("FX_WALLET_DRAFT_INVALID");
      expect(invalid.body.message).toMatch(/EUR was restored, but the other changes were not saved/);
      const [kept] = await w.q(`SELECT optional, total_amount::text AS total FROM vouchers WHERE id = $1`, [
        invalid.body.voucherId,
      ]);
      expect(kept.optional).toBe(true);
      expect(await walletEur(w, world.walletId)).toBe("1000.000000");
    });
  });

  it("refuses other roles, USD payouts and non-wallet vouchers pass through", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const paymentId = await postDirectPayment(w, world, "100.00");
      const manager = await (
        await w.agentFor("Manager")
      )
        .patch(`/api/vouchers/${paymentId}/optional`)
        .send({ optional: true });
      expect(manager.status).toBe(403);

      const usd = await w.agent.post(`/api/factory/fx-agent-wallets/${world.walletId}/settle`).send({
        paymentVoucher: true,
        usdAmount: "11.25",
        rateUsdPerEur: "1.125",
        targetKind: "ledger",
        targetId: world.accrualId,
        requestKey: `${w.tag}-usd-payout`,
      });
      expect(usd.status, usd.text).toBe(201);
      const refused = await w.agent.patch(`/api/vouchers/${usd.body.voucherId}/optional`).send({ optional: true });
      expect(refused.status).toBe(409);
      expect(refused.body.message).toMatch(/Only a direct EUR supplier payment/);

      const [accrual] = await w.q(
        `SELECT voucher_id FROM voucher_entries WHERE ledger_account_id = $1 ORDER BY id LIMIT 1`,
        [world.accrualId]
      );
      // An ordinary journal is left to the regular Optional route.
      const plain = await w.agent.patch(`/api/vouchers/${accrual.voucher_id}/optional`).send({ optional: true });
      expect(plain.body.replacedVoucherId).toBeUndefined();
      expect(await ledgerState(w)).toMatchObject({ settlements: 2 });
      expect(await walletEur(w, world.walletId)).toBe("890.000000");
    });
  });
});
