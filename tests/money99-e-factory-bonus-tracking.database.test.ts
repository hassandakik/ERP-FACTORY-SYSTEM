/** Daily production bonuses, and tracking results that cannot be stored. Everything is rolled back. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import type { CarrierTrackResult } from "../server/lib/trackingProviders/types";
import * as erpTracking from "../server/services/container-tracking/persistence";
import * as factoryTracking from "../server/services/factory-container-tracking/persistence";
import {
  expenseAccountTx,
  postTargetBonusPaymentsInTransaction,
} from "../server/services/factory/target-bonus-payment/targetBonusPaymentService";
import { rowInserter } from "./helpers/insertRow";
import { whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const MONDAY = "2026-06-15";
const factoryRows = (w: FactoryWorld) => {
  const insert = rowInserter(w.one);
  return (table: string, values: Row = {}) => insert(table, { company_id: w.companyId, ...values });
};

it("a tracking result that cannot be stored never stops the tracking run", async () => {
  await withFactoryWorld(async (w) => {
    const add = factoryRows(w);
    const container = await add("factory_containers", { container_number: `${w.tag}C` });
    const event = { date: new Date("2026-06-15T00:00:00Z"), status: "GATE OUT", location: "Dubai", description: "Out" };
    const result: CarrierTrackResult = {
      success: true,
      provider: "maersk",
      carrier: "Maersk",
      containerNumber: `${w.tag}C`,
      latestStatus: null,
      latestLocation: null,
      latestEventDate: null,
      latestDescription: null,
      eta: null,
      events: [event],
      raw: null,
    };
    const shipment = {
      trackingId: "t",
      done: true,
      states: [{ date: "2026-06-15T00:00:00Z", status: "In transit", location: "Dubai" }],
    };
    const track = async () => {
      await factoryTracking.saveTrackingCheck(container, "maersk", "ok", null, {});
      await factoryTracking.saveDirectEvents(container, result);
      await factoryTracking.saveParcelsAppEvents(container, shipment);
      await factoryTracking.setSchedulerMeta(container, "recent", null);
      await erpTracking.saveDirectEvents(container, result);
    };
    const stored = async () =>
      (
        await w.q(
          `SELECT (SELECT count(*)::int FROM factory_container_tracking_checks WHERE container_id=$1) AS checks,
                  (SELECT count(*)::int FROM factory_container_tracking_events WHERE container_id=$1) AS events,
                  tracking_last_skip_reason AS reason FROM factory_containers WHERE id=$1`,
          [container]
        )
      )[0];
    await whileFailing(w, /^(insert|update)/i, track);
    expect(await stored()).toEqual({ checks: 0, events: 0, reason: null });
    await asStoredEvidence(w, track);
    expect(await stored()).toEqual({ checks: 1, events: 2, reason: "recent" });
  });
});

describe("a daily production bonus", () => {
  async function review(w: FactoryWorld) {
    const add = factoryRows(w);
    const worker_id = await add("factory_workers", { full_name: "Worker" });
    await add("factory_target_bonus_reviews", {
      worker_id,
      production_date: MONDAY,
      target_bales: "10",
      produced_bales: 12,
      extra_bales: "2",
      rate_per_bale: "3",
      bonus_amount: "6",
      status: "approved",
      reviewed_by: w.userId,
    });
    const cash = await ledgerOf(w, "TILL", "Cash");
    const pay = () =>
      db.transaction((tx) =>
        postTargetBonusPaymentsInTransaction(
          tx,
          w.companyId,
          {
            paymentDate: MONDAY,
            cashAccountId: cash,
            currency: "USD",
            confirm: true,
            selections: [{ date: MONDAY, workerId: worker_id, expectedAmount: "6.00" }],
          },
          { userId: w.userId, username: w.username }
        )
      );
    const paid = () => w.q("SELECT id FROM factory_target_bonus_payments WHERE company_id=$1", [w.companyId]);
    return { add, worker_id, cash, pay, paid };
  }

  it("is not paid in a week that has the weekly flat bonus", async () => {
    await withFactoryWorld(async (w) => {
      const { add, pay, paid } = await review(w);
      await add("factory_production_target_bonus_weekly_methods", {
        effective_week: MONDAY,
        method: "weekly_flat",
        flat_bonus_usd: "5",
        created_by: w.userId,
        request_key: `${w.tag}-m`,
      });
      await expect(pay()).rejects.toThrow(/Weekly flat bonus is selected/);
      expect(await paid()).toEqual([]);
    });
  });

  it("is not paid on top of a manual bonus of the same week", async () => {
    await withFactoryWorld(async (w) => {
      const { add, worker_id, cash, pay, paid } = await review(w);
      const manual = await asStoredEvidence(w, () =>
        add("factory_target_bonus_manual_payments", {
          worker_id,
          week_start: MONDAY,
          amount_usd: "4",
          cash_ledger_account_id: cash,
          expense_ledger_account_id: cash,
          payment_date: MONDAY,
          payment_voucher_id: 1,
          posted_by: w.userId,
          request_key: "00000000-0000-4000-8000-000000000001",
          status: "POSTED",
        })
      );
      await expect(pay()).rejects.toThrow(/A manual bonus was already paid/);
      expect(await paid()).toEqual([]);
      await asStoredEvidence(w, () => w.q("DELETE FROM factory_target_bonus_manual_payments WHERE id=$1", [manual]));
      await pay();
      expect(await paid()).toHaveLength(1);
    });
  });

  it("needs an expense account that is still an expense", async () => {
    await withFactoryWorld(async (w) => {
      await ledgerOf(w, "FACTORY_PRODUCTION_BONUS_EXPENSE", "Income");
      await expect(db.transaction((tx) => expenseAccountTx(tx, w.companyId))).rejects.toThrow(/not an expense account/);
    });
  });
});
