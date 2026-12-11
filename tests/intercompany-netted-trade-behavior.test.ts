/**
 * Linked trades whose at-cost internal sale was netted against its cost (by
 * the import, or later by the legacy normalization) keep that elimination
 * through later changes, on the intercompany trade fixture in a rolled-back
 * transaction:
 *   - cancelling restores the internal source classification with one extra
 *     technical journal, which an un-netted trade does not get;
 *   - a confirmed shared charge on a netted trade is owed straight to the
 *     original supplier, while an un-netted trade accrues it on the charge
 *     accrual ledger.
 */
import { describe, expect, it } from "vitest";

import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { cancelUnreceivedTrade } from "../server/services/intercompany/cancel";
import { confirmSharedCharge } from "../server/services/intercompany/sharedChargeSync";

const world = <T>(work: (w: IntercompanyTradeWorld) => Promise<T>) =>
  withRolledBackPool(async (client) => work(await createIntercompanyTradeWorld(client)));

let keySeq = 0;
const key = (prefix: string) => `${prefix}-${process.pid}-${++keySeq}`;

async function restoreJournals(w: IntercompanyTradeWorld, tradeId: number) {
  return w.q<{ account: number; debit: string; credit: string }>(
    `SELECT entry.ledger_account_id AS account, entry.debit_amount::numeric(14,2)::text AS debit,
            entry.credit_amount::numeric(14,2)::text AS credit
       FROM vouchers voucher JOIN voucher_entries entry ON entry.voucher_id = voucher.id
      WHERE voucher.company_id = $1 AND voucher.description = $2
      ORDER BY entry.id`,
    [w.sourceCompanyId, `Restore internal source classification after cancellation, trade ${tradeId}`]
  );
}

async function cancel(w: IntercompanyTradeWorld, tradeId: number) {
  return cancelUnreceivedTrade(
    {
      tradeId,
      expectedVersion: 1,
      requestKey: key("cancel"),
      postingDate: "2026-06-25",
      reason: "Sale called off",
      cancellationEvidence: "Buyer letter 2026-06-24",
      sharedChargeDecision: "none",
      confirmGoodsNotReceived: true,
      confirmNoRealCashReversal: true,
    },
    w.identity()
  );
}

describe("cancelling a netted linked trade", () => {
  it("re-books the eliminated internal sale and cost, which an un-netted trade does not need", () =>
    world(async (w) => {
      const netted = await w.trade("N");
      await netted.audit({ technicalProfitNetting: true });
      const plain = await w.trade("P");
      await plain.audit();

      await cancel(w, netted.tradeId);
      await cancel(w, plain.tradeId);

      // The fixture's landed cost is 100.00: Dr cost / Cr sale undoes the elimination.
      expect(await restoreJournals(w, netted.tradeId)).toEqual([
        { account: w.accounts.sourceCostAccountId, debit: "100.00", credit: "0.00" },
        { account: w.accounts.sourceSalesAccountId, debit: "0.00", credit: "100.00" },
      ]);
      expect(await restoreJournals(w, plain.tradeId)).toEqual([]);
    }));

  it("treats a trade normalized after import as netted too", () =>
    world(async (w) => {
      const normalized = await w.trade("L");
      await normalized.audit();
      const [relationship] = await w.q<{ id: number }>(
        `SELECT relationship_id AS id FROM intercompany_audit_events WHERE source_company_id = $1 LIMIT 1`,
        [w.sourceCompanyId]
      );
      await w.q(
        `INSERT INTO intercompany_audit_events (event_key, relationship_id, source_company_id, event_type, payload)
         VALUES ($1, $2, $3, 'intercompany-internal-profit-netted', '{}'::jsonb)`,
        [`ic-technical-profit-normalized:${normalized.tradeId}`, relationship.id, w.sourceCompanyId]
      );
      await cancel(w, normalized.tradeId);
      expect(await restoreJournals(w, normalized.tradeId)).toHaveLength(2);
    }));
});

describe("confirming a shared charge", () => {
  async function chargeCredits(w: IntercompanyTradeWorld, tradeIds: number[], netted: boolean) {
    for (const tradeId of tradeIds) {
      // The fixture records no import evidence by default; add it, netted or not.
      const [row] = await w.q<{ batch_id: number }>(
        `SELECT batch_id FROM intercompany_import_batch_containers WHERE trade_id = $1`,
        [tradeId]
      );
      const [relationship] = await w.q<{ id: number }>(
        `SELECT relationship_id AS id FROM intercompany_trades WHERE id = $1`,
        [tradeId]
      );
      await w.q(
        `INSERT INTO intercompany_audit_events (event_key, relationship_id, source_company_id, event_type, payload)
         VALUES ($1, $2, $3, 'container-import-confirmed', $4::jsonb)`,
        [
          `ic-container-import:${row.batch_id}:${tradeId}`,
          relationship.id,
          w.sourceCompanyId,
          JSON.stringify(netted ? { technicalProfitNetting: true } : {}),
        ]
      );
    }
    const [{ last }] = await w.q<{ last: number }>(`SELECT COALESCE(MAX(id), 0)::int AS last FROM vouchers`);
    await confirmSharedCharge(
      {
        sourceCompanyId: w.sourceCompanyId,
        invoiceKey: `INV-${w.tag}`,
        chargeType: "freight",
        faceAmount: "40.00",
        evidenceReference: "Carrier invoice 77",
        postingDate: "2026-06-10",
        requestKey: key("charge"),
        reason: "Shared ocean freight",
        allocations: tradeIds.map((tradeId) => ({ tradeId, expectedVersion: 1, amount: "20.00" })),
      },
      w.identity()
    );
    const [credits] = await w.q<{ accrual: string; supplier: string }>(
      `SELECT COALESCE(SUM(entry.credit_amount) FILTER (WHERE entry.ledger_account_id = $3), 0)::numeric(14,2)::text AS accrual,
              COALESCE(SUM(entry.credit_amount) FILTER (WHERE entry.supplier_id IS NOT NULL), 0)::numeric(14,2)::text AS supplier
         FROM vouchers voucher JOIN voucher_entries entry ON entry.voucher_id = voucher.id
        WHERE voucher.company_id = $1 AND voucher.id > $2`,
      [w.sourceCompanyId, last, w.accounts.sourceChargeAccrualAccountId]
    );
    return credits;
  }

  it("accrues the charge on the accrual ledger for an un-netted trade", () =>
    world(async (w) => {
      const a = await w.trade("A", "OTW", undefined, "PO workbook");
      const b = await w.trade("B", "OTW", undefined, "PO workbook");
      expect(await chargeCredits(w, [a.tradeId, b.tradeId], false)).toEqual({ accrual: "40.00", supplier: "0.00" });
    }));

  it("owes the charge to the original supplier for a netted trade", () =>
    world(async (w) => {
      const a = await w.trade("A", "OTW", undefined, "PO workbook");
      const b = await w.trade("B", "OTW", undefined, "PO workbook");
      expect(await chargeCredits(w, [a.tradeId, b.tradeId], true)).toEqual({ accrual: "0.00", supplier: "40.00" });
    }));
});
