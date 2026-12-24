/** After a linked container is received: permanent reversal, a replacement receipt and a changed transport fee. */
import type { PoolClient } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { committedHistoricalTrade, signInOwner } from "./helpers/committedHistoricalTrade";
import type { HistoricalOtwMode } from "./helpers/historicalOtwRehearsal/context";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

async function received(client: PoolClient, mode: HistoricalOtwMode, charged = false) {
  const t = await committedHistoricalTrade(client, mode);
  const { w, seed } = t;
  const transporter = await w.ledger(seed.erp, "TRANSPORTER", "Liability");
  const receipt = await t.receive(
    charged
      ? [
          { kind: "duties", description: "Duties", amount: "8.50", creditAccountId: transporter },
          { kind: "transport", description: "Transport", amount: "11.50", creditAccountId: transporter },
        ]
      : undefined
  );
  const { agent, switchTo } = await signInOwner(w, seed.erp);
  const stock = async () => {
    const [row] = await w.q(
      "SELECT quantity::float8 AS quantity, total_value::float8 AS value FROM inventory WHERE company_id=$1 AND location_id=$2",
      [seed.erp, seed.locationId]
    );
    return row;
  };
  return { ...t, receipt, transporter, agent, switchTo, stock };
}

describe("permanent correction of a linked receipt", () => {
  const correction = async (s: Awaited<ReturnType<typeof received>>, over: Record<string, unknown> = {}) => ({
    action: "reverse",
    expectedVersion: await s.version(),
    receiptId: s.receipt.receiptId,
    requestKey: `${s.w.tag}-correct`,
    postingDate: "2026-06-22",
    reason: "Wrong container was counted",
    confirmedLocalChargeCorrection: false,
    ...over,
  });
  const path = (tradeId: number) => `/api/intercompany-container-trading/lifecycle/${tradeId}/receive`;

  it("takes the stock and its journal back out once and answers a repeat with the same result", async () => {
    await withRolledBackPool(async (client) => {
      const s = await received(client, "direct-git");
      expect(await s.stock()).toEqual({ quantity: 1, value: 100 });
      const body = await correction(s);
      const send = (input: object) => s.agent.post(path(s.tradeId)).send(input);
      const early = await send({ ...body, postingDate: "2026-06-19" });
      expect(early.body.message).toBe("Correction date must be on or after the original receipt and not in the future");
      const stale = await send({ ...body, expectedVersion: body.expectedVersion + 1 });
      expect(stale.body.code).toBe("IC_RECEIPT_CORRECTION_STALE");
      const done = await send(body);
      expect(done.status, done.text).toBe(201);
      expect(done.body).toMatchObject({ tradeId: s.tradeId, reversedReceiptId: s.receipt.receiptId });
      expect(await s.stock()).toEqual({ quantity: 0, value: 0 });
      const again = await send(body);
      expect(again.body).toEqual({
        tradeId: s.tradeId,
        reversedReceiptId: s.receipt.receiptId,
        replacementReceiptId: null,
        replayed: true,
      });
      const other = await send({ ...body, requestKey: `${s.w.tag}-another` });
      expect(other.body.code).toBe("IC_RECEIPT_CORRECTION_REPLAY");
      const books = await s.w.q(
        `SELECT SUM(e.debit_amount-e.credit_amount)::float8 AS balance FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
          WHERE v.company_id=$1 AND e.ledger_account_id=$2`,
        [s.seed.erp, s.seed.inventoryAccountId]
      );
      expect(books).toEqual([{ balance: 0 }]);
    });
  });

  it("replaces the receipt in one step and is refused from Properties", async () => {
    await withRolledBackPool(async (client) => {
      const s = await received(client, "direct-git");
      const replacement = {
        locationId: s.seed.locationId,
        inventoryAccountId: s.seed.inventoryAccountId,
        arrivalEvidence: "Corrected gate pass 4412",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
      };
      const body = await correction(s, { action: "replace", replacement });
      await s.switchTo(s.seed.properties);
      const wrong = await s.agent.post(path(s.tradeId)).send(body);
      expect(`${wrong.status} ${wrong.body.code}`).toBe("403 IC_RECEIPT_CORRECTION_SCOPE");
      await s.switchTo(s.seed.erp);
      const done = await s.agent.post(path(s.tradeId)).send(body);
      expect(done.status, done.text).toBe(201);
      expect(done.body.replacementReceiptId).toBeGreaterThan(s.receipt.receiptId);
      expect(await s.stock()).toEqual({ quantity: 1, value: 100 });
      const again = await s.agent.post(path(s.tradeId)).send(body);
      expect(again.body).toMatchObject({ replacementReceiptId: done.body.replacementReceiptId, replayed: true });
    });
  });

  it("refuses a receipt whose local charges were already paid", async () => {
    await withRolledBackPool(async (client) => {
      const s = await received(client, "periodic-supplier", true);
      const res = await s.agent.post(path(s.tradeId)).send(await correction(s));
      expect(res.body.code).toBe("IC_RECEIPT_CORRECTION_PAYMENTS");
    });
  });
});

describe("transport fee of a received linked container", () => {
  it("revalues the payment and the stock, and keeps dates, version and rights", async () => {
    await withRolledBackPool(async (client) => {
      const s = await received(client, "periodic-supplier", true);
      expect(await s.stock()).toEqual({ quantity: 1, value: 120 });
      const [{ id: voucherId }] = await s.w.q<{ id: number }>(
        "SELECT voucher_id AS id FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=$1 AND kind='transport'",
        [s.tradeId]
      );
      const entries = () =>
        s.w.q<{ account: number; debit: number; credit: number }>(
          `SELECT ledger_account_id AS account, debit_amount::float8 AS debit, credit_amount::float8 AS credit
             FROM voucher_entries WHERE voucher_id=$1 ORDER BY debit_amount DESC`,
          [voucherId]
        );
      const [expense] = await entries();
      expect(expense.debit).toBe(11.5);
      const become = async (role: string) => {
        await s.w.q("UPDATE user_company_roles SET role=$1 WHERE user_id=$2 AND company_id=$3", [
          role,
          s.w.userId,
          s.seed.erp,
        ]);
        await s.switchTo(s.seed.erp);
      };
      await become("Admin");
      const opened = await s.agent.get(`/api/vouchers/${voucherId}`);
      const editVersion = opened.body.editVersion ?? opened.body.voucher?.editVersion;
      expect(editVersion).toEqual(expect.any(String));
      const body = {
        voucherType: "Payment",
        voucherDate: "2026-06-20",
        currency: "USD",
        paymentAccountType: "ledger",
        paymentAccountId: s.transporter,
        entries: [{ accountType: "ledger", accountId: expense.account, amount: "21.50" }],
        expectedVersion: editVersion,
      };
      const save = async (over: Record<string, unknown> = {}) =>
        s.agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send({ ...body, ...over });
      const moved = await save({ voucherDate: "2026-06-21" });
      expect(moved.body.message, moved.text).toBe("Keep the original location and dates when changing transport.");
      expect((await save({ expectedVersion: "0".repeat(64) })).body.message).toBe(
        "Reopen the latest payment before editing its transport fee."
      );
      const saved = await save();
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body).toMatchObject({ transportRevalued: true, voucher: { totalAmount: "21.50" } });
      expect(await entries()).toEqual([
        { account: expense.account, debit: 21.5, credit: 0 },
        { account: s.transporter, debit: 0, credit: 21.5 },
      ]);
      expect(await s.stock()).toEqual({ quantity: 1, value: 130 });
      await become("Manager");
      expect((await save()).status).toBe(403);
      expect(await s.stock()).toEqual({ quantity: 1, value: 130 });
    });
  });
});
