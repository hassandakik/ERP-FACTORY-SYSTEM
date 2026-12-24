/** Payment screen of a linked company pair: what is open on converted containers, paying it and taking it back. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { committedHistoricalTrade, signInOwner } from "./helpers/committedHistoricalTrade";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const BASE = "/api/intercompany-container-trading/payments";
afterEach(() => vi.unstubAllEnvs());

describe("payments between linked companies", () => {
  it("lists what is due, posts the same cash in both books, and reverses it once", async () => {
    await withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "periodic-supplier");
      const { w, seed } = t;
      const { agent } = await signInOwner(w, seed.erp);
      const pairs = await agent.get(`${BASE}/relationships`);
      expect(pairs.status, pairs.text).toBe(200);
      expect(JSON.stringify(pairs.body)).toContain(`"relationshipId":${w.relationshipId}`);
      const setup = async () => {
        const res = await agent.get(`${BASE}/pairs/${w.relationshipId}/setup`);
        expect(res.status, res.text).toBe(200);
        return res.body;
      };
      const before = await setup();
      expect(before.purchaseOrders).toMatchObject([{ tradeId: t.tradeId, applied: "0.00", unpaid: "100.00" }]);

      const payment = {
        relationshipId: w.relationshipId,
        requestKey: `${w.tag}-payment`,
        paymentDate: "2026-06-21",
        currency: "USD",
        transactionAmount: "40.00",
        historicalRate: "1",
        sourceReceiptAccount: { type: "cash", id: seed.sourceCash },
        destinationPaymentAccount: { type: "cash", id: seed.cash },
        transferReference: "BANK-REF-1",
        confirmationEvidence: "Both statements seen",
        reason: "Part payment",
        confirmedSourceReceipt: true,
        confirmedDestinationPayment: true,
        allocations: [{ tradeId: t.tradeId, expectedVersion: await t.version(), amount: "40.00" }],
      };
      const paid = await agent.post(`${BASE}/confirm`).send(payment);
      expect(paid.status, paid.text).toBe(201);
      const history = async () => (await agent.get(`${BASE}/pairs/${w.relationshipId}/history`)).body.history;
      expect(await history()).toMatchObject([
        { id: paid.body.paymentId, applied: [{ tradeId: t.tradeId, amount: "40.00" }] },
      ]);
      const cash = (account: number) =>
        w.q(
          `SELECT SUM(e.debit_amount-e.credit_amount)::float8 AS balance FROM voucher_entries e
             JOIN vouchers v ON v.id=e.voucher_id WHERE e.ledger_account_id=$1 AND v.voucher_date>='2026-06-21'`,
          [account]
        );
      expect((await setup()).purchaseOrders).toMatchObject([{ applied: "40.00", unpaid: "60.00" }]);
      expect(await cash(seed.sourceCash)).toEqual([{ balance: 40 }]);
      expect(await cash(seed.cash)).toEqual([{ balance: -40 }]);

      const reversal = {
        requestKey: `${w.tag}-reverse`,
        reversalDate: "2026-06-22",
        reason: "Transfer bounced",
        confirmedSourceReversal: true,
        confirmedDestinationReversal: true,
      };
      const missing = await agent.post(`${BASE}/2147483000/reverse`).send(reversal);
      expect(`${missing.status} ${missing.body.code}`).toBe("404 IC_PAYMENT_NOT_FOUND");
      const reversed = await agent.post(`${BASE}/${paid.body.paymentId}/reverse`).send(reversal);
      expect(reversed.status, reversed.text).toBe(200);
      expect(await cash(seed.sourceCash)).toEqual([{ balance: 0 }]);
      expect(await cash(seed.cash)).toEqual([{ balance: 0 }]);
      expect((await history())[0].applied).toEqual([]);
      const again = await agent.post(`${BASE}/${paid.body.paymentId}/reverse`).send(reversal);
      expect(again.body).toMatchObject({ replayed: true });
    });
  });
});
