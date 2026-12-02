/**
 * Production bonus payments in the Factory Daybook, over HTTP in a rolled-back
 * world: deleting a paid daily bonus from the Daybook posts the accounting
 * reversal (claim REVERSED, offsetting Receipt) and keeps both Daybook rows as
 * audit, the posted rows cannot be edited or the reversal deleted, and the
 * active Daybook - legacy list and paginated list - shows neither side nor a
 * synthetic voucher row for a reversed daily or manual bonus, so the deletion
 * nets to zero.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { createBonusWorld, type BonusWorld } from "./helpers/productionBonusFixture";

const CHECKOUT = "/api/factory/production-target-bonuses/checkout";
const DAY = "2026-01-05";
const PAY_DATE = "2026-01-10";
const RANGE = { startDate: "2026-01-01", endDate: "2026-01-31" };

async function paidDailyBonus(w: FactoryWorld, b: BonusWorld) {
  const worker = await b.worker("Daily Paid");
  await b.rate("company", "1.5");
  await b.day(DAY, worker, 5, 9);
  const preview = await w.agent.get(CHECKOUT).query({ from: DAY, to: DAY, method: "standard" });
  const offer = preview.body.offers.find((o: { workerId: number }) => o.workerId === worker);
  const paid = await w.agent.post(`${CHECKOUT}/pay`).send({
    confirm: true,
    method: "standard",
    paymentDate: PAY_DATE,
    cashAccountId: b.cashId,
    currency: "USD",
    selections: [{ workerId: worker, date: DAY, expectedAmount: offer.amount, token: offer.token }],
  });
  expect(paid.status, paid.text).toBe(201);
  const [payment] = await b.q<{ id: number; payment_voucher_id: number }>(
    `SELECT id, payment_voucher_id FROM factory_target_bonus_payments WHERE company_id = $1`,
    [b.companyId]
  );
  return payment;
}

const bonusEntries = (b: BonusWorld) =>
  b.q<{ id: number; tx_type: string }>(
    `SELECT id, tx_type FROM factory_daybook_entries WHERE company_id = $1 AND tx_type LIKE 'PRODUCTION_TARGET_%' ORDER BY id`,
    [b.companyId]
  );

async function activeDaybook(w: FactoryWorld) {
  const legacy = await w.agent.get("/api/factory/daybook").query(RANGE);
  expect(legacy.status, legacy.text).toBe(200);
  const paged = await w.agent.get("/api/factory/daybook").query({ ...RANGE, page: 1, limit: 200 });
  expect(paged.status, paged.text).toBe(200);
  return {
    legacy: legacy.body as Array<Record<string, unknown>>,
    paged: paged.body.items as Array<Record<string, unknown>>,
  };
}

describe("production bonus payments in the Factory Daybook", () => {
  it("reverses a daily bonus deleted from the Daybook and keeps the audit rows out of the active list", () =>
    withFactoryWorld(async (w) => {
      const b = await createBonusWorld(w.client, w.companyId);
      const payment = await paidDailyBonus(w, b);
      const [entry] = await bonusEntries(b);
      expect(entry.tx_type).toBe("PRODUCTION_TARGET_BONUS_PAYMENT");
      const before = await activeDaybook(w);
      expect(before.legacy.some((row) => row.id === entry.id)).toBe(true);

      const edit = await w.agent
        .put(`/api/factory/daybook/${entry.id}`)
        .send({ description: "Changed", reason: "Correcting the description" });
      expect(edit.status).toBe(409);
      expect(edit.body.message).toMatch(/cannot be edited/);

      const manager = await w.agentFor("Manager");
      expect((await manager.delete(`/api/factory/daybook/entry/${entry.id}`)).status).toBe(403);

      const deleted = await w.agent.delete(`/api/factory/daybook/entry/${entry.id}`);
      expect(deleted.status, deleted.text).toBe(200);
      expect(deleted.body).toMatchObject({ success: true, retainedAudit: true });
      const [claim] = await b.q<{ status: string; reversal_voucher_id: number }>(
        `SELECT status, reversal_voucher_id FROM factory_target_bonus_payments WHERE id = $1`,
        [payment.id]
      );
      expect(claim.status).toBe("REVERSED");
      const [receipt] = await b.q(`SELECT voucher_type FROM vouchers WHERE id = $1`, [claim.reversal_voucher_id]);
      expect(receipt).toEqual({ voucher_type: "Receipt" });

      // Both sides stay as audit, the reversal cannot be deleted, and neither
      // the entries nor their vouchers appear in the active Daybook.
      const entries = await bonusEntries(b);
      expect(entries.map((row) => row.tx_type)).toEqual([
        "PRODUCTION_TARGET_BONUS_PAYMENT",
        "PRODUCTION_TARGET_BONUS_REVERSAL",
      ]);
      expect((await w.agent.delete(`/api/factory/daybook/entry/${entries[1].id}`)).status).toBe(409);
      const after = await activeDaybook(w);
      for (const rows of [after.legacy, after.paged]) {
        expect(rows.some((row) => String(row.txType ?? "").startsWith("PRODUCTION_TARGET_"))).toBe(false);
        expect(
          rows.some((row) => [payment.payment_voucher_id, claim.reversal_voucher_id].includes(Number(row.referenceId)))
        ).toBe(false);
      }
    }));

  it("keeps a reversed manual bonus out of the active Daybook as well", () =>
    withFactoryWorld(async (w) => {
      const b = await createBonusWorld(w.client, w.companyId);
      const worker = await b.worker("Manual Paid");
      await b.day(DAY, worker, 5, 5);
      const posted = await w.agent.post(`${CHECKOUT}/manual-pay`).send({
        confirm: true,
        currency: "USD",
        weekStart: DAY,
        rosterDate: DAY,
        paymentDate: PAY_DATE,
        cashAccountId: b.cashId,
        requestKey: randomUUID(),
        selections: [{ workerId: worker, amount: "12.50" }],
      });
      expect(posted.status, posted.text).toBe(201);
      const list = await w.agent.get(`${CHECKOUT}/manual-payments`).query({ weekStart: DAY });
      const paymentId = list.body.payments[0].id;
      const [vouchers] = await b.q<{ payment_voucher_id: number }>(
        `SELECT payment_voucher_id FROM factory_target_bonus_manual_payments WHERE id = $1`,
        [paymentId]
      );
      // Posted: the payout appears once, as its own Daybook entry, not also as a voucher row.
      const posting = await activeDaybook(w);
      for (const rows of [posting.legacy, posting.paged]) {
        expect(rows.filter((row) => row.txType === "PRODUCTION_TARGET_MANUAL_BONUS_PAYMENT")).toHaveLength(1);
        expect(rows.some((row) => Number(row.referenceId) === vouchers.payment_voucher_id)).toBe(false);
      }
      const reversed = await w.agent
        .post(`${CHECKOUT}/manual-payments/${paymentId}/reverse`)
        .send({ confirm: true, reversalDate: "2026-01-11", reason: "Paid twice" });
      expect(reversed.status, reversed.text).toBe(200);
      const [claim] = await b.q<{ reversal_voucher_id: number }>(
        `SELECT reversal_voucher_id FROM factory_target_bonus_manual_payments WHERE id = $1`,
        [paymentId]
      );

      expect((await bonusEntries(b)).map((row) => row.tx_type)).toEqual([
        "PRODUCTION_TARGET_MANUAL_BONUS_PAYMENT",
        "PRODUCTION_TARGET_MANUAL_BONUS_REVERSAL",
      ]);
      const after = await activeDaybook(w);
      for (const rows of [after.legacy, after.paged]) {
        expect(rows.some((row) => String(row.txType ?? "").startsWith("PRODUCTION_TARGET_"))).toBe(false);
        expect(
          rows.some((row) => [vouchers.payment_voucher_id, claim.reversal_voucher_id].includes(Number(row.referenceId)))
        ).toBe(false);
      }
    }));
});
