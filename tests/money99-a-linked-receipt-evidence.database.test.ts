/** Undoing a linked container receipt or repeating a paired payment: only while its stored evidence still agrees. */
import type { PoolClient } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import {
  correctLinkedReceiptTx,
  planLinkedReceiptReversalTx,
  type CorrectLinkedReceiptInput,
} from "../server/services/intercompany/correctLinkedReceipt";
import type { MirroredPaymentInput } from "../server/services/intercompany/accessiblePaymentPair";
import {
  confirmMirroredPayment,
  rehearseHistoricalMirroredPaymentTx,
} from "../server/services/intercompany/confirmMirroredPayment";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { assertTradeAccess } from "../server/services/intercompany/tradeSync";
import { committedHistoricalTrade } from "./helpers/committedHistoricalTrade";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

/** Runs `work` after changing stored evidence, in a savepoint that is always undone; returns what it was refused with. */
async function refusedAfter(w: IntercompanyTradeWorld, change: [string, unknown[]], work: () => Promise<unknown>) {
  let message = "accepted";
  await db
    .transaction(async () => {
      await w.q("SET LOCAL session_replication_role = replica");
      const changed = await w.q(`${change[0]} RETURNING 1 AS changed`, change[1]);
      expect(changed.length).toBeGreaterThan(0);
      await w.q("SET LOCAL session_replication_role = origin");
      message = await work().then(
        () => "accepted",
        (error: unknown) => (error instanceof Error ? error.message : String(error))
      );
      throw new Error("undo");
    })
    .catch((error: unknown) => {
      if (!(error instanceof Error && error.message === "undo")) throw error;
    });
  return message;
}

async function received(client: PoolClient) {
  const t = await committedHistoricalTrade(client, "direct-git");
  const receipt = await t.receive();
  const { w } = t;
  const actor = w.identity(t.seed.erp);
  const { inventoryAccountId, locationId } = t.seed;
  const input: CorrectLinkedReceiptInput = {
    tradeId: t.tradeId,
    expectedVersion: await t.version(),
    receiptId: receipt.receiptId,
    requestKey: `m99-reverse-${w.tag}`,
    action: "reverse",
    postingDate: "2026-06-21",
    reason: "Wrong container received",
    confirmedLocalChargeCorrection: false,
  };
  const stored = await assertTradeAccess(t.tradeId, actor);
  const plan = (over: Partial<CorrectLinkedReceiptInput> = {}) =>
    db.transaction((tx) => planLinkedReceiptReversalTx(tx, stored, { ...input, ...over }, actor));
  return { w, receiptId: receipt.receiptId, locationId, inventoryAccountId, stored, input, plan };
}

describe("planning the reversal of a linked receipt", () => {
  it("shows the exact stock and ledger effect, and changes nothing", async () => {
    await withRolledBackPool(async (client) => {
      const home = await received(client);
      const { w } = home;
      const stock = () =>
        w.q("SELECT quantity::text, total_value::text FROM inventory WHERE company_id = $1", [w.destinationCompanyId]);
      const before = await stock();
      const plan = await home.plan();
      expect(plan).toMatchObject({
        accountingBasis: "git",
        landedCost: "100.00",
        localChargeTotal: "0.00",
        inventoryValue: "100.00",
        rows: [{ quantity: "1.000", value: "100.00", afterValue: "0.00" }],
      });
      const effect = (list: readonly { lines: readonly { side: string; accountId: number; amount: string }[] }[]) =>
        list.flatMap(({ lines }) => lines.map((row) => `${row.side} ${row.accountId} ${row.amount}`)).sort();
      const git = w.accounts.destinationGitAccountId;
      expect(effect(plan.originalVouchers)).toEqual(
        [`debit ${home.inventoryAccountId} 100.00`, `credit ${git} 100.00`].sort()
      );
      expect(effect(plan.reversalVouchers)).toEqual(
        [`credit ${home.inventoryAccountId} 100.00`, `debit ${git} 100.00`].sort()
      );
      expect(await stock()).toEqual(before);
    });
  });

  it("is refused for another trade, for charges that were never posted, and from the sending company", async () => {
    await withRolledBackPool(async (client) => {
      const home = await received(client);
      const { w } = home;
      await expect(home.plan({ tradeId: home.stored.id + 1 })).rejects.toThrow(
        "Only the selected trade's permanent receipt reversal is supported"
      );
      await expect(home.plan({ confirmedLocalChargeCorrection: true })).rejects.toThrow(
        "Local charge approval or journals do not match"
      );
      await expect(
        db.transaction((tx) => correctLinkedReceiptTx(tx, home.stored, home.input, w.identity(w.sourceCompanyId)))
      ).rejects.toMatchObject({ code: "IC_RECEIPT_CORRECTION_SCOPE", status: 403 });
    });
  });

  it("is refused once any stored stock evidence no longer agrees with the receipt", async () => {
    await withRolledBackPool(async (client) => {
      const { w, receiptId, plan } = await received(client);
      const event = `event_key = 'ic-destination-stock-received:${receiptId}'`;
      const company = [w.destinationCompanyId];
      const changes: [string, unknown[], string][] = [
        [
          `INSERT INTO intercompany_audit_events (event_key, relationship_id, source_company_id, event_type, payload)
           VALUES ('m99-lifecycle', $1, $2, 'intercompany-linked-receipt-lifecycle', $3::jsonb)`,
          [w.relationshipId, w.sourceCompanyId, JSON.stringify({ receiptId: String(receiptId) })],
          "suspended, restored or re-dated",
        ],
        ["UPDATE inventory SET quantity = quantity + 1 WHERE company_id = $1", company, "no longer matches"],
        [
          "UPDATE canonical_stock_movements SET unit_cost = unit_cost + 1 WHERE company_id = $1",
          company,
          "Original canonical receipt movement does not reconcile",
        ],
        [
          "UPDATE intercompany_destination_receipt_items SET quantity = quantity + 1 WHERE receipt_id = $1",
          [receiptId],
          "does not match the original received line",
        ],
        [
          `UPDATE intercompany_audit_events SET payload = jsonb_set(payload, '{landedCost}', '"99.00"') WHERE ${event}`,
          [],
          "Receipt header does not match its immutable stock event",
        ],
        [
          `UPDATE intercompany_audit_events
              SET payload = jsonb_set(payload, '{stockEvidence}', (payload->'stockEvidence') || (payload->'stockEvidence'))
            WHERE ${event}`,
          [],
          "Receipt stock evidence is missing or duplicated",
        ],
        [`DELETE FROM intercompany_audit_events WHERE ${event}`, [], "stock audit is missing"],
        ["DELETE FROM inventory WHERE company_id = $1", company, "Receipt stock is no longer available"],
      ];
      for (const [text, params, message] of changes) {
        expect(await refusedAfter(w, [text, params], () => plan())).toContain(message);
      }
      expect((await plan()).landedCost).toBe("100.00");
    });
  });

  it("a receipt key that an earlier receipt used cannot book a second container", async () => {
    await withRolledBackPool(async (client) => {
      const home = await received(client);
      const { w } = home;
      const second = await w.trade("B");
      await expect(
        receiveLinkedTrade(
          {
            tradeId: second.tradeId,
            expectedVersion: 1,
            requestKey: `${w.tag}-receipt`,
            postingDate: "2026-06-20",
            locationId: home.locationId,
            inventoryAccountId: home.inventoryAccountId,
            arrivalEvidence: "Gate pass 4412 signed",
            reason: "Container arrived",
            confirmPhysicalArrival: true,
            confirmNoAdditionalUnpostedCharges: true,
          },
          w.identity(w.destinationCompanyId)
        )
      ).rejects.toMatchObject({ code: "IC_RECEIPT_REPLAY" });
      expect(
        await w.q("SELECT id FROM intercompany_destination_receipts WHERE trade_id = $1", [second.tradeId])
      ).toEqual([]);
    });
  });
});

describe("a payment booked in both companies", () => {
  async function pairedPayment(w: IntercompanyTradeWorld) {
    const [first, second] = [await w.trade("A"), await w.trade("B")];
    const cashOf = (company: number) =>
      w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,$2::varchar,$2::text,'Cash') RETURNING id",
        [company, `${w.tag}CASH`]
      );
    const input: MirroredPaymentInput = {
      relationshipId: w.relationshipId,
      requestKey: `m99-payment-${w.tag}`,
      paymentDate: "2026-06-15",
      currency: "USD",
      transactionAmount: "50.00",
      historicalRate: "1",
      sourceReceiptAccount: { type: "cash", id: await cashOf(w.sourceCompanyId) },
      destinationPaymentAccount: { type: "cash", id: await cashOf(w.destinationCompanyId) },
      transferReference: "TRF-12345",
      confirmationEvidence: "Bank statement line 42",
      reason: "Container settlement",
      confirmedSourceReceipt: true,
      confirmedDestinationPayment: true,
      allocations: [
        { tradeId: second.tradeId, expectedVersion: 1, amount: "20.00" },
        { tradeId: first.tradeId, expectedVersion: 1, amount: "30.00" },
      ],
    };
    const pay = (over: Partial<MirroredPaymentInput> = {}) =>
      confirmMirroredPayment({ ...input, ...over }, w.identity());
    return { input, pay };
  }

  it("is booked once however its POs are ordered, and its key cannot name another payment", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const { input, pay } = await pairedPayment(w);
      const first = await pay();
      const again = await pay({ allocations: [...input.allocations].reverse() });
      expect(again).toMatchObject({ paymentId: first.paymentId, replayed: true, usdAmount: "50.00" });
      await expect(pay({ reason: "Another settlement" })).rejects.toMatchObject({ code: "IC_PAYMENT_REPLAY" });
      expect(
        await w.q("SELECT count(*)::int AS n FROM intercompany_container_payments WHERE relationship_id = $1", [
          w.relationshipId,
        ])
      ).toEqual([{ n: 1 }]);
    });
  });

  it("is not replayed when its vouchers or its own record were altered", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const { pay } = await pairedPayment(w);
      const { sourceVoucherId } = await pay();
      const changes: [string, unknown[], string][] = [
        [
          "UPDATE vouchers SET total_amount = 51 WHERE id = $1",
          [sourceVoucherId],
          "accounting header does not reconcile",
        ],
        [
          "UPDATE voucher_entries SET debit_amount = 51 WHERE voucher_id = $1 AND debit_amount > 0",
          [sourceVoucherId],
          "accounts, amounts or FX evidence do not reconcile",
        ],
      ];
      for (const [text, params, message] of changes) {
        expect(await refusedAfter(w, [text, params], () => pay())).toContain(message);
      }
    });
  });

  it("a historical rehearsal needs a developer of the pair and cash allocated in full", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const { input } = await pairedPayment(w);
      const rehearse = (over: Partial<MirroredPaymentInput>, role = "Developer", company = w.sourceCompanyId) =>
        db.transaction((tx) =>
          rehearseHistoricalMirroredPaymentTx(tx, { ...input, ...over }, w.identity(company, role))
        );
      vi.stubEnv("NODE_ENV", "test");
      await expect(rehearse({}, "Data Entry")).rejects.toThrow("restricted to disposable Developer rehearsals");
      await expect(rehearse({ allocations: [] })).rejects.toThrow("requires fully allocated new USD cash");
      const outsider = await w.company("X", "erp");
      await expect(rehearse({}, "Developer", outsider)).rejects.toThrow(
        "Historical payment actor does not belong to pair"
      );
      vi.unstubAllEnvs();
      expect(await w.q("SELECT id FROM intercompany_container_payments")).toEqual([]);
    });
  });
});
