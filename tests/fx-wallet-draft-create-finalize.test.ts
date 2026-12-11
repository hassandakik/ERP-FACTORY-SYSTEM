/**
 * Optional EUR FX wallet drafts: creation through the Payment voucher route
 * (server/routes/vouchers/fxAgentPaymentSourceGuard.ts) and finalizing through
 * POST /api/vouchers/:id/finalize
 * (server/routes/factory/fxAgentWalletDraftLifecycle.ts).
 *
 * Pinned: a wallet ledger can never be credited by an ordinary Payment; every
 * malformed draft is refused before anything is written; finalizing is limited
 * to Admin/Owner/Developer, refuses drafts that are not a single EUR supplier
 * payment, and otherwise posts the wallet settlement and retires the draft.
 */
import request from "supertest";
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { postPaymentReceiptVoucherTx } from "../server/services/accounting/payment-receipt-voucher-posting/paymentReceiptVoucherPosting";
import { rolledBackApp, withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  WALLET_BOOK_RATE,
  createDraft,
  draftBody,
  fxDraftWorld,
  ledger,
  ledgerState,
  today,
} from "./helpers/fxWalletDraftWorld";

describe("creating a Payment from an FX wallet ledger", () => {
  it("refuses an ordinary Payment and every malformed Optional draft without writing", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const before = await ledgerState(w);

      const ordinary = await w.agent
        .post("/api/vouchers/payment-receipt")
        .send(
          draftBody(world, { optional: false, fxWalletDraft: undefined, currency: "USD", exchangeRate: undefined })
        );
      expect(ordinary.status).toBe(409);
      expect(ordinary.body.code).toBe("FX_WALLET_PAYMENT_REQUIRED");

      const line = (patch: Record<string, unknown>) => [
        { accountType: "factorySupplier", accountId: world.supplierId, amount: "100.00", ...patch },
      ];
      const invalid: Record<string, unknown>[] = [
        { currency: "USD" },
        { entries: [...line({}), ...line({})] },
        { entries: line({ accountType: "ledger" }) },
        { entries: line({ accountId: 0 }) },
        { entries: line({ amount: "1.234" }) },
        { entries: line({ amount: "0" }) },
        { exchangeRate: "rate" },
        { exchangeRate: "0" },
      ];
      for (const patch of invalid) {
        const res = await w.agent.post("/api/vouchers/payment-receipt").send(draftBody(world, patch));
        expect(res.status, JSON.stringify(patch)).toBe(400);
        expect(res.body.code).toBe("FX_WALLET_DRAFT_INVALID");
      }

      await w.q(`UPDATE factory_suppliers SET is_active = false WHERE id = $1`, [world.supplierId]);
      const inactive = await w.agent.post("/api/vouchers/payment-receipt").send(draftBody(world));
      expect(inactive.status).toBe(400);
      expect(inactive.body.message).toMatch(/active factory supplier/);
      await w.q(`UPDATE factory_suppliers SET is_active = true WHERE id = $1`, [world.supplierId]);

      const manager = await (await w.agentFor("Manager")).post("/api/vouchers/payment-receipt").send(draftBody(world));
      expect(manager.status).toBe(400);
      expect(manager.body.code).toBe("FX_WALLET_DRAFT_INVALID");

      expect(await ledgerState(w)).toEqual(before);
    });
  });

  it("leaves requests without a session or a numeric Pay From account to the route's own checks", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const before = await ledgerState(w);
      const anonymous = await request(await rolledBackApp())
        .post("/api/vouchers/payment-receipt")
        .send(draftBody(world));
      expect(anonymous.status).toBe(401);
      const badLedger = await w.agent
        .post("/api/vouchers/payment-receipt")
        .send(draftBody(world, { paymentAccountId: "wallet" }));
      expect(badLedger.status).toBeGreaterThanOrEqual(400);
      expect(badLedger.body.code).toBeUndefined();
      expect(await ledgerState(w)).toEqual(before);
    });
  });
});

describe("POST /api/vouchers/:id/finalize for an Optional FX wallet draft", () => {
  it("refuses roles below Admin and drafts that are not one EUR supplier payment", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world);

      const manager = await (await w.agentFor("Manager")).post(`/api/vouchers/${draftId}/finalize`).send({});
      expect(manager.status).toBe(403);

      // An Optional wallet Payment to a ledger account has no supplier line.
      const target = await ledger(w, "TG");
      const ledgerDraft = await db.transaction((tx) =>
        postPaymentReceiptVoucherTx(tx, {
          companyId: w.companyId,
          voucherType: "Payment",
          voucherDate: today(),
          paymentAccountType: "ledger",
          paymentAccountId: world.walletLedgerId,
          entries: [{ accountType: "ledger", accountId: target, amount: "40.00" }],
          notes: "",
          optional: true,
          currency: "EUR",
          exchangeRate: WALLET_BOOK_RATE,
          effectiveDate: null,
          sourceId: `${w.companyId}:${w.tag}-ledger-draft`,
          actor: { userId: w.userId, username: w.username },
          reason: "test",
        })
      );
      const before = await ledgerState(w);
      const refused = await w.agent.post(`/api/vouchers/${ledgerDraft.voucher.id}/finalize`).send({});
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe("FX_WALLET_DRAFT_INVALID");
      expect(await ledgerState(w)).toEqual(before);
    });
  });

  it("posts the wallet settlement, retires the draft and passes other vouchers on", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world, "120.00");

      const notNumeric = await w.agent.post(`/api/vouchers/draft/finalize`).send({});
      expect(notNumeric.body.code).toBeUndefined();

      const finalized = await w.agent.post(`/api/vouchers/${draftId}/finalize`).send({});
      expect(finalized.status, finalized.text).toBe(201);
      expect(finalized.body.quote).toMatchObject({ eur: "120.000000", targetCurrency: "EUR", gainUsd: "0.000000" });
      expect(await ledgerState(w)).toMatchObject({ drafts: 0, settlements: 1 });
      const [draft] = await w.q(`SELECT deleted_at FROM vouchers WHERE id = $1`, [draftId]);
      expect(draft.deleted_at).not.toBeNull();
      const [op] = await w.q(
        `SELECT voucher_id, target_id, source_amount::text AS eur FROM factory_fx_agent_wallet_operations
         WHERE company_id = $1 AND kind = 'EUR_SETTLEMENT'`,
        [w.companyId]
      );
      expect(op).toMatchObject({ voucher_id: finalized.body.voucherId, target_id: world.supplierId });
      expect(Number(op.eur)).toBe(120);

      // The posted Payment is no longer a draft, so finalize hands it on.
      const again = await w.agent.post(`/api/vouchers/${finalized.body.voucherId}/finalize`).send({});
      expect(again.body.code).toBeUndefined();
      expect(await ledgerState(w)).toMatchObject({ settlements: 1 });
    });
  });
});
