/** An FX agent's EUR wallet: how it is valued in the net position, and cancelling a payment made from it. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { cancelFxAgentSettlementVoucherTx } from "../server/services/factory/fxAgentSettlementCancellation";
import { fxDraftWorld, ledgerState, postDirectPayment, today } from "./helpers/fxWalletDraftWorld";
import { asStoredEvidence, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function wallets(w: FactoryWorld, query = "") {
  const res = await w.agent.get(`/api/factory/net-position${query}`).set("X-Client-Date", today());
  expect(res.status, res.text.slice(0, 400)).toBe(200);
  return res;
}

describe("the wallet in the net position", () => {
  it("keeps its book value and says why when no EUR rate is set or the wallet and the ledger disagree", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const bare = await wallets(w);
      expect(JSON.stringify(bare.body)).toContain("Set EUR rate in Factory Settings to value this FX balance");
      await asStoredEvidence(w, () =>
        w.q("UPDATE ledger_accounts SET opening_balance = 1200 WHERE id = $1", [world.walletLedgerId])
      );
      const apart = await wallets(w);
      expect(JSON.stringify(apart.body)).toContain(
        "FX wallet and posted ledger do not agree; showing historical ledger value"
      );
    });
  });
});

describe("a wallet valued at a saved EUR rate", () => {
  const rated = async (w: FactoryWorld) => {
    const world = await fxDraftWorld(w);
    await w.q(
      `INSERT INTO factory_fx_rates (company_id, currency_code, rate_to_usd, effective_date, source, created_at)
       VALUES ($1, 'EUR', 1.25, '2026-01-01', 'manual', '2026-01-01')`,
      [w.companyId]
    );
    return world;
  };

  it("shows the EUR at that rate today, and the gain over what the euros cost", async () => {
    await withFactoryWorld(async (w) => {
      const world = await rated(w);
      const res = await wallets(w);
      const shown: Row[] = res.body.fxAgentWallets;
      expect(shown).toHaveLength(1);
      expect(shown[0]).toMatchObject({ accountId: world.walletLedgerId, synchronized: true });
      expect(shown.map((row) => [row.eur, row.currentUsd].map(Number))).toEqual([[1000, 1250]]);
      expect(
        await w.q("SELECT opening_balance::float8 AS usd FROM ledger_accounts WHERE id = $1", [world.walletLedgerId])
      ).toEqual([{ usd: 1111.5 }]);
    });
  });

  it("shows the same for a past day on which the wallet already held the euros", async () => {
    await withFactoryWorld(async (w) => {
      const world = await rated(w);
      await asStoredEvidence(w, async () => {
        for (const table of ["factory_fx_agent_wallet_operations", "factory_fx_agent_wallets", "ledger_accounts"])
          await w.q(`UPDATE ${table} SET created_at = '2026-01-02' WHERE company_id = $1`, [w.companyId]);
        await w.q("UPDATE factory_fx_agent_wallets SET activated_on = '2026-01-02' WHERE company_id = $1", [
          w.companyId,
        ]);
        await w.q("UPDATE factory_fx_agent_wallet_operations SET effective_date = '2026-01-02' WHERE company_id = $1", [
          w.companyId,
        ]);
      });
      const res = await wallets(w, "?asOf=2026-02-01");
      const shown: Row[] = res.body.fxAgentWallets;
      expect(shown.map((row) => [row.accountId, Number(row.eur), Number(row.currentUsd)])).toEqual([
        [world.walletLedgerId, 1000, 1250],
      ]);
    });
  });
});

describe("cancelling a payment made from the wallet", () => {
  async function paid(w: FactoryWorld) {
    const world = await fxDraftWorld(w);
    const voucherId = await postDirectPayment(w, world);
    const cancel = (id = voucherId) =>
      db.transaction((tx) =>
        cancelFxAgentSettlementVoucherTx({
          tx,
          companyId: w.companyId,
          voucherId: id,
          actor: { userId: w.userId, username: w.username },
          asOfDate: today(),
        })
      );
    const storedAsPurchase = () =>
      asStoredEvidence(w, () =>
        w.q(
          `UPDATE factory_fx_agent_wallet_operations
              SET kind = 'USD_TO_EUR', source_currency = 'USD', target_currency = 'EUR', target_kind = NULL, target_id = NULL
            WHERE voucher_id = $1`,
          [voucherId]
        )
      );
    return { world, voucherId, cancel, storedAsPurchase };
  }
  const voucher = (w: FactoryWorld, id: number, set: { type: string; deletedAt?: string }) =>
    asStoredEvidence(w, () =>
      w.q("UPDATE vouchers SET voucher_type = $2, deleted_at = $3 WHERE id = $1", [id, set.type, set.deletedAt ?? null])
    );

  it("returns the EUR to the wallet once, together with the voucher", async () => {
    await withFactoryWorld(async (w) => {
      const { voucherId, cancel, world } = await paid(w);
      expect((await ledgerState(w)).settlements).toBe(1);
      expect(await cancel(world.walletLedgerId + 1000000)).toBe(false);
      expect(await cancel()).toBe(true);
      expect((await ledgerState(w)).settlements).toBe(0);
      expect(await w.q("SELECT deleted_at IS NOT NULL AS gone FROM vouchers WHERE id = $1", [voucherId])).toEqual([
        { gone: true },
      ]);
      expect(await cancel()).toBe(false);
    });
  });

  it("is refused when the voucher is no longer an active payment", async () => {
    await withFactoryWorld(async (w) => {
      const { voucherId, cancel } = await paid(w);
      await voucher(w, voucherId, { type: "Sales" });
      await expect(cancel()).rejects.toThrow("Linked FX settlement has an unexpected voucher type");
      await voucher(w, voucherId, { type: "Payment" });
      await voucher(w, voucherId, { type: "Payment", deletedAt: "2026-01-01" });
      await expect(cancel()).rejects.toThrow("FX payment was already cancelled or is missing");
      expect((await ledgerState(w)).settlements).toBe(1);
    });
  });

  it("is refused when the operation is not a payment, or the wallet would no longer match the ledger", async () => {
    await withFactoryWorld(async (w) => {
      const { world, cancel, storedAsPurchase, voucherId } = await paid(w);
      await asStoredEvidence(w, () =>
        w.q("UPDATE ledger_accounts SET opening_balance = 1300 WHERE id = $1", [world.walletLedgerId])
      );
      await expect(cancel()).rejects.toThrow("would leave native EUR and historical USD ledger out of sync");
      await storedAsPurchase();
      await expect(cancel()).rejects.toThrow("FX payment link changed. Reload before cancelling");
      expect(await w.q("SELECT deleted_at FROM vouchers WHERE id = $1", [voucherId])).toEqual([{ deleted_at: null }]);
    });
  });
});
