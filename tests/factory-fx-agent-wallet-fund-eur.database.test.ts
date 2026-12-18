/**
 * Funding an FX agent EUR wallet from USD through
 * POST /api/factory/fx-agent-wallets/:id/fund-eur
 * (server/services/factory/fxAgentWalletFunding.ts), against a real
 * rolled-back Postgres factory world.
 *
 * Pinned: a new funding posts exactly one USD Payment (wallet Dr / source Cr)
 * and one USD_TO_EUR operation that keeps the wallet reconciled; linking the
 * wallet's exact unmatched USD Payment records the operation without posting
 * anything; a repeated request key or voucher replays the recorded result
 * without writing; and refused requests write nothing.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { postFactoryVoucherTx } from "../server/services/factory/factory-voucher-posting/factoryVoucherPosting";
import { getFxAgentWalletSnapshot, loadFxAgentWallets } from "../server/services/factory/fxAgentWalletDb";
import type { FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ledger, today } from "./helpers/fxWalletDraftWorld";

interface FundingWorld {
  walletLedgerId: number;
  walletId: number;
  bankId: number;
}

interface EntryRow {
  ledgerId: number;
  currency: string;
  debit: string;
  credit: string;
}

/** A USD bank ledger and an FX agent wallet opened with USD 1111.50 and no operations. */
async function fundingWorld(w: FactoryWorld): Promise<FundingWorld> {
  const bankId = await ledger(w, "BANK", "5000");
  const walletLedgerId = await ledger(w, "AG", "1111.50");
  const activated = await w.agent
    .post("/api/factory/fx-agent-wallets")
    .send({ ledgerAccountId: walletLedgerId, confirmUsdSource: true });
  expect(activated.status, activated.text).toBe(201);
  return { walletLedgerId, walletId: Number(activated.body.walletId), bankId };
}

function fund(w: FactoryWorld, world: FundingWorld, body: Record<string, unknown>) {
  return w.agent.post(`/api/factory/fx-agent-wallets/${world.walletId}/fund-eur`).send(body);
}

/** Row counts that any funding write would change. */
async function writeCounts(w: FactoryWorld) {
  const [row] = await w.q<{ vouchers: number; entries: number; operations: number }>(
    `SELECT (SELECT count(*)::int FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL) AS vouchers,
            (SELECT count(*)::int FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
              WHERE v.company_id = $1) AS entries,
            (SELECT count(*)::int FROM factory_fx_agent_wallet_operations WHERE company_id = $1) AS operations`,
    [w.companyId]
  );
  return row;
}

async function entries(w: FactoryWorld, voucherId: number) {
  return w.q<EntryRow>(
    `SELECT ledger_account_id::int AS "ledgerId", transaction_currency AS currency,
            debit_amount::numeric(18,2)::text AS debit, credit_amount::numeric(18,2)::text AS credit
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC, id`,
    [voucherId]
  );
}

async function operations(w: FactoryWorld) {
  return w.q(
    `SELECT id::int, wallet_id::int AS "walletId", effective_date::text AS date, kind, source_currency AS "sourceCurrency",
            source_amount::text AS usd, target_currency AS "targetCurrency", target_amount::text AS eur,
            rate_usd_per_eur::numeric(20,10)::text AS rate, source_book_usd::text AS "sourceBookUsd",
            voucher_id::int AS "voucherId", request_key AS "requestKey", narration, created_by AS "createdBy"
       FROM factory_fx_agent_wallet_operations WHERE company_id = $1 ORDER BY id`,
    [w.companyId]
  );
}

async function snapshot(w: FactoryWorld, world: FundingWorld) {
  const [wallet] = (await loadFxAgentWallets(w.companyId, today())).filter((row) => row.id === world.walletId);
  return getFxAgentWalletSnapshot(wallet, today());
}

/** A posted USD Payment moving `usd` from the bank into the wallet ledger, outside the funding flow. */
async function unmatchedTransfer(w: FactoryWorld, world: FundingWorld, usd: string, key: string) {
  const posted = await db.transaction((tx) =>
    postFactoryVoucherTx(tx, {
      companyId: w.companyId,
      voucherType: "Payment",
      voucherDate: today(),
      currency: "USD",
      description: "Unmatched USD transfer to FX agent",
      source: { sourceType: "test-fx-fund-eur", sourceId: `${w.tag}-${key}` },
      lines: [
        { ledgerAccountId: world.walletLedgerId, debit: usd },
        { ledgerAccountId: world.bankId, credit: usd },
      ],
    })
  );
  return posted.voucher.id;
}

describe("funding an FX agent EUR wallet from a new USD payment", () => {
  it("posts one USD Payment and one USD_TO_EUR operation, and replays the request key without writing", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const before = await writeCounts(w);
      expect((await snapshot(w, world)).synchronized).toBe(true);

      const body = { usd: "230.00", eur: "200.00", sourceId: world.bankId, requestKey: `${w.tag}-fund-1` };
      const res = await fund(w, world, body);
      expect(res.status, res.text).toBe(201);
      expect(res.body).toEqual({ id: expect.any(Number), voucherId: expect.any(Number), replayed: false });
      const voucherId = Number(res.body.voucherId);

      const [voucher] = await w.q(
        `SELECT v.voucher_type AS type, v.currency, v.voucher_date::text AS date, v.optional,
                r.source_type AS "sourceType", r.source_id AS "sourceId", v.description
           FROM vouchers v JOIN accounting_posting_requests r ON r.voucher_id = v.id AND r.company_id = v.company_id
          WHERE v.id = $1 AND v.company_id = $2`,
        [voucherId, w.companyId]
      );
      expect(voucher).toEqual({
        type: "Payment",
        currency: "USD",
        date: today(),
        optional: false,
        sourceType: "factory-fx-agent-funding",
        sourceId: `${body.requestKey}:voucher`,
        description: "USD to EUR wallet transfer: EUR 200.00 at 1.1500000000",
      });
      expect(await entries(w, voucherId)).toEqual([
        { ledgerId: world.walletLedgerId, currency: "USD", debit: "230.00", credit: "0.00" },
        { ledgerId: world.bankId, currency: "USD", debit: "0.00", credit: "230.00" },
      ]);
      expect(await operations(w)).toEqual([
        {
          id: Number(res.body.id),
          walletId: world.walletId,
          date: today(),
          kind: "USD_TO_EUR",
          sourceCurrency: "USD",
          usd: "230.000000",
          targetCurrency: "EUR",
          eur: "200.000000",
          rate: "1.1500000000",
          sourceBookUsd: "230.000000",
          voucherId,
          requestKey: body.requestKey,
          narration: "USD payment funding EUR wallet",
          createdBy: w.username,
        },
      ]);
      expect(await writeCounts(w)).toEqual({
        vouchers: before.vouchers + 1,
        entries: before.entries + 2,
        operations: before.operations + 1,
      });

      const after = await snapshot(w, world);
      expect(after.ledgerBookUsd).toBe("1341.500000");
      expect(after.state.eur).toBe("200.000000");
      expect(after.synchronized).toBe(true);
      expect(after.latestOperationDate).toBe(today());

      const counts = await writeCounts(w);
      const replay = await fund(w, world, body);
      expect(replay.status, replay.text).toBe(201);
      expect(replay.body).toEqual({ id: res.body.id, voucherId, replayed: true });
      expect(await writeCounts(w)).toEqual(counts);
    });
  });
});

describe("funding an FX agent EUR wallet by linking an existing payment", () => {
  it("records the operation against the exact unmatched Payment without reposting it, and replays by voucher", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const paymentId = await unmatchedTransfer(w, world, "300.00", "link");
      const unmatched = await snapshot(w, world);
      expect(unmatched.synchronized).toBe(false);
      expect(unmatched.bookDifferenceUsd).toBe("300.000000");
      const before = await writeCounts(w);
      const legs = await entries(w, paymentId);

      const body = { usd: "300.00", eur: "250.00", voucherId: paymentId, requestKey: `${w.tag}-link-1` };
      const res = await fund(w, world, body);
      expect(res.status, res.text).toBe(201);
      expect(res.body).toEqual({ id: expect.any(Number), voucherId: paymentId, replayed: false });

      expect(await writeCounts(w)).toEqual({ ...before, operations: before.operations + 1 });
      expect(await entries(w, paymentId)).toEqual(legs);
      expect(await operations(w)).toEqual([
        expect.objectContaining({
          id: Number(res.body.id),
          kind: "USD_TO_EUR",
          usd: "300.000000",
          eur: "250.000000",
          rate: "1.2000000000",
          sourceBookUsd: "300.000000",
          voucherId: paymentId,
          requestKey: body.requestKey,
        }),
      ]);
      const after = await snapshot(w, world);
      expect(after.synchronized).toBe(true);
      expect(after.ledgerBookUsd).toBe("1411.500000");
      expect(after.state.eur).toBe("250.000000");

      const counts = await writeCounts(w);
      const replay = await fund(w, world, { ...body, requestKey: `${w.tag}-link-2` });
      expect(replay.status, replay.text).toBe(201);
      expect(replay.body).toEqual({ id: res.body.id, voucherId: paymentId, replayed: true });
      expect(await writeCounts(w)).toEqual(counts);
    });
  });
});

describe("refused fundings", () => {
  it("refuse mismatched replays, wrong sources and non-exact payments without writing", async () => {
    await withFactoryWorld(async (w) => {
      const world = await fundingWorld(w);
      const key = `${w.tag}-refuse-1`;
      const first = await fund(w, world, { usd: "115.00", eur: "100.00", sourceId: world.bankId, requestKey: key });
      expect(first.status, first.text).toBe(201);
      const counts = await writeCounts(w);

      const refusals: [Record<string, unknown>, RegExp][] = [
        [{ usd: "116.00", eur: "100.00", sourceId: world.bankId, requestKey: key }, /already linked/],
        [
          { usd: "115.00", eur: "99.00", voucherId: Number(first.body.voucherId), requestKey: `${key}x` },
          /already linked/,
        ],
        [
          { usd: "50.00", eur: "40.00", sourceId: world.walletLedgerId, requestKey: `${w.tag}-own` },
          /separate USD ledger/,
        ],
      ];
      for (const [body, message] of refusals) {
        const res = await fund(w, world, body);
        expect(res.status, JSON.stringify(body)).toBe(400);
        expect(res.body.message).toMatch(message);
      }
      expect(await writeCounts(w)).toEqual(counts);

      const paymentId = await unmatchedTransfer(w, world, "80.00", "partial");
      const withUnmatched = await writeCounts(w);
      const unmatchedRefusals: [Record<string, unknown>, RegExp][] = [
        [{ usd: "70.00", eur: "60.00", voucherId: paymentId, requestKey: `${w.tag}-short` }, /exact unmatched USD/],
        [{ usd: "80.00", eur: "70.00", sourceId: world.bankId, requestKey: `${w.tag}-new` }, /Reconcile the existing/],
        [
          { usd: "80.00", eur: "70.00", voucherId: paymentId + 100000, requestKey: `${w.tag}-gone` },
          /posted USD Payment/,
        ],
      ];
      for (const [body, message] of unmatchedRefusals) {
        const res = await fund(w, world, body);
        expect(res.status, JSON.stringify(body)).toBe(400);
        expect(res.body.message).toMatch(message);
      }
      expect(await writeCounts(w)).toEqual(withUnmatched);
      expect((await operations(w)).map((op) => op.requestKey)).toEqual([key]);
    });
  });
});
