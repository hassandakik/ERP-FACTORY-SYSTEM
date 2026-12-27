/**
 * Restoring a cancelled V5 container
 * (server/services/factory/stock-allocation-v5/restoreCancelledContainerAtomic.ts)
 * against the real database.
 *
 * Each refusal is checked to leave the order CANCELLED with its archived bale
 * history untouched; the successful paths check the restored status, the
 * moved bale links and the removed ORDER_CANCELLED daybook entry.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import {
  restoreCancelledContainerAtomically,
  RestoreCancelledContainerError,
} from "../server/services/factory/stock-allocation-v5/restoreCancelledContainerAtomic";
import { createProformaLoadingFixture } from "./helpers/proformaLoadingFixture";

type Fixture = Awaited<ReturnType<typeof createProformaLoadingFixture>>;
let fx: Fixture;
let seq = 0;

const rows = (result: unknown) => (result as { rows: Record<string, unknown>[] }).rows;

async function cancelledOrder(proformaId: number | null, loadingStarted = false): Promise<number> {
  const result = await db.execute(sql`INSERT INTO customer_orders
      (company_id, customer_id, order_date, status, proforma_id_used, location_id, loading_started_at)
    VALUES (${fx.companyId}, ${fx.customerId}, '2026-01-01', 'CANCELLED', ${proformaId}, ${fx.locationId},
      ${loadingStarted ? sql`now()` : null}) RETURNING id`);
  return Number(rows(result)[0].id);
}

async function newBale(code: string | null): Promise<number> {
  seq += 1;
  const reference = `RCA-${fx.companyId}-${seq}`;
  const result = await db.execute(sql`INSERT INTO factory_bales
      (company_id, bale_code, reference_number, weight_kg, status, article_code)
    VALUES (${fx.companyId}, ${reference}, ${reference}, 40, 'IN_STOCK', ${code}) RETURNING id`);
  return Number(rows(result)[0].id);
}

async function archive(orderId: number, baleId: number, code: string | null) {
  await db.execute(sql`INSERT INTO customer_order_bales_history
      (order_id, original_id, bale_id, bale_reference, location_id, weight, article_code, bale_name, price_used)
    VALUES (${orderId}, ${baleId}, ${baleId}, ${"REF-" + baleId}, ${fx.locationId}, 40, ${code}, ${code}, 10)`);
}

async function state(orderId: number) {
  const order = rows(await db.execute(sql`SELECT status FROM customer_orders WHERE id = ${orderId}`))[0];
  const history = rows(
    await db.execute(sql`SELECT COUNT(*)::int AS n FROM customer_order_bales_history WHERE order_id = ${orderId}`)
  )[0];
  const live = rows(
    await db.execute(sql`SELECT COUNT(*)::int AS n FROM customer_order_bales WHERE order_id = ${orderId}`)
  )[0];
  return { status: order.status, history: history.n, live: live.n };
}

async function expectRefusal(orderId: number, status: number, message: RegExp) {
  const before = await state(orderId);
  const error = await restoreCancelledContainerAtomically({ companyId: fx.companyId, orderId }).catch((e) => e);
  expect(error).toBeInstanceOf(RestoreCancelledContainerError);
  expect(error.status).toBe(status);
  expect(error.message).toMatch(message);
  expect(await state(orderId)).toEqual(before);
  return error as RestoreCancelledContainerError;
}

beforeAll(async () => {
  fx = await createProformaLoadingFixture("rcatom");
});

afterAll(async () => {
  const orders = sql`SELECT id FROM customer_orders WHERE company_id = ${fx.companyId}`;
  await db.execute(sql`DELETE FROM customer_order_bales_history WHERE order_id IN (${orders})`);
  await fx.cleanup();
});

describe("restore refusals before the transaction", () => {
  it("returns 404 for an unknown or other-company container", async () => {
    const error = await restoreCancelledContainerAtomically({ companyId: fx.companyId, orderId: 2147483000 }).catch(
      (e) => e
    );
    expect(error).toMatchObject({ status: 404, message: "Container not found" });
  });

  it("refuses containers that are not cancelled or not linked to a proforma", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 5 }]);
    const draft = await fx.loading({ proformaId, status: "DRAFT", kind: "snapshot", expected: [] });
    await expectRefusal(draft, 400, /Only CANCELLED/);
    const legacy = await cancelledOrder(null);
    await expectRefusal(legacy, 400, /Only V5 containers/);
  });
});

describe("restore refusals inside the transaction", () => {
  it("refuses duplicate history links and bales missing from the company", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 5 }]);
    const duplicate = await cancelledOrder(proformaId);
    const bale = await newBale("A");
    await archive(duplicate, bale, "A");
    await archive(duplicate, bale, "A");
    await expectRefusal(duplicate, 400, /invalid or duplicate/);

    const missing = await cancelledOrder(proformaId);
    await archive(missing, 2147483000, "A");
    await expectRefusal(missing, 400, /no longer belong/);
  });

  it("refuses when an archived bale was reused by another active order", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 5 }]);
    const cancelled = await cancelledOrder(proformaId);
    const bale = await newBale("A");
    await archive(cancelled, bale, "A");
    const active = await fx.loading({ proformaId, status: "LOADING", kind: "snapshot", expected: [] });
    await db.execute(sql`INSERT INTO customer_order_bales
        (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code, bale_name)
      VALUES (${active}, ${bale}, ${"LIVE-" + bale}, ${fx.locationId}, 40, 10, 'A', 'A')`);
    await expectRefusal(cancelled, 400, new RegExp(`bale LIVE-${bale} is already linked to active order #${active}`));
    await db.execute(sql`UPDATE customer_order_bales SET bale_reference = '' WHERE order_id = ${active}`);
    await expectRefusal(cancelled, 400, new RegExp(`bale # is already linked to active order #${active}`));
  });

  it("refuses when the linked proforma was deleted", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 5 }]);
    const cancelled = await cancelledOrder(proformaId);
    await archive(cancelled, await newBale("A"), "A");
    await db.execute(sql`UPDATE customer_proformas SET deleted_at = now() WHERE id = ${proformaId}`);
    await expectRefusal(cancelled, 400, /Linked proforma is unavailable/);
  });

  it("refuses archived bales that no longer fit the proforma's remaining capacity", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 1 }]);
    const cancelled = await cancelledOrder(proformaId);
    await archive(cancelled, await newBale("A"), "A");
    await archive(cancelled, await newBale("a"), "a");
    await archive(cancelled, await newBale(null), null);
    const error = await expectRefusal(cancelled, 400, /no longer fit/);
    expect(error.details?.capacityIssues).toEqual(expect.arrayContaining([expect.anything()]));
  });

  it.each([
    ["changed", "UPDATE customer_orders SET status = 'DRAFT' WHERE id = $1", /changed while restore was starting/, 400],
    ["deleted", "DELETE FROM customer_orders WHERE id = $1", /Container not found/, 404],
  ])(
    "refuses when the container was %s while waiting for the proforma lock",
    async (_label, change, message, status) => {
      const proformaId = await fx.proforma([{ code: "A", qty: 5 }]);
      const cancelled = await cancelledOrder(proformaId);
      const holder = await pool.connect();
      try {
        await holder.query("BEGIN");
        await holder.query("SELECT pg_advisory_xact_lock($1::integer, $2::integer)", [fx.companyId, proformaId]);
        const pending = restoreCancelledContainerAtomically({ companyId: fx.companyId, orderId: cancelled }).catch(
          (e) => e
        );
        for (let attempt = 0; attempt < 100; attempt += 1) {
          const waiting = await pool.query(
            "SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND classid = $1 AND objid = $2",
            [fx.companyId, proformaId]
          );
          if (waiting.rowCount) break;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        await holder.query(change, [cancelled]);
        await holder.query("COMMIT");
        const error = await pending;
        expect(error).toBeInstanceOf(RestoreCancelledContainerError);
        expect(error.message).toMatch(message);
        expect(error.status).toBe(status);
      } finally {
        holder.release();
      }
    }
  );
});

describe("successful restores", () => {
  it("restores an empty never-loaded container to DRAFT and removes its cancellation entry", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 5 }]);
    const cancelled = await cancelledOrder(proformaId);
    await db.execute(sql`INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, reference_table, reference_id)
      VALUES (${fx.companyId}, '2026-01-02', 'ORDER_CANCELLED', 'Cancelled', 'customer_orders', ${cancelled})`);
    const result = await restoreCancelledContainerAtomically({ companyId: fx.companyId, orderId: cancelled });
    expect(result).toEqual({ id: cancelled, restoredTo: "DRAFT", balasRestored: 0 });
    expect((await state(cancelled)).status).toBe("DRAFT");
    const entries = rows(
      await db.execute(sql`SELECT COUNT(*)::int AS n FROM factory_daybook_entries
      WHERE company_id = ${fx.companyId} AND tx_type = 'ORDER_CANCELLED' AND reference_id = ${cancelled}`)
    );
    expect(entries[0].n).toBe(0);
  });

  it("restores a started container to LOADING and moves its archived bales back", async () => {
    const proformaId = await fx.proforma([
      { code: "A", qty: 3 },
      { code: "B", qty: 1 },
    ]);
    const cancelled = await cancelledOrder(proformaId, true);
    await archive(cancelled, await newBale("A"), "A");
    await archive(cancelled, await newBale("A"), " a ");
    await archive(cancelled, await newBale("B"), "B");
    const result = await restoreCancelledContainerAtomically({ companyId: fx.companyId, orderId: cancelled });
    expect(result).toEqual({ id: cancelled, restoredTo: "LOADING", balasRestored: 3 });
    expect(await state(cancelled)).toEqual({ status: "LOADING", history: 0, live: 3 });
  });
});
