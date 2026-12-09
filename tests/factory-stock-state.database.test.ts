/**
 * The Factory stock state service (server/services/factory/factoryStockState.ts,
 * audit item 3.6): bale status moves and raw-stock consumption against
 * PostgreSQL, in one rolled-back transaction per test.
 *
 * Pinned: a transition moves only the company's bales in the given statuses
 * (and active ones when asked) and leaves a factory_row_history row per bale;
 * a take picks the oldest (or newest) bales in pick order, skips bales already
 * moved and reports fewer when there are not enough; raw-stock consumption
 * moves used_kg by the signed delta, only for the company's row.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import {
  changeFactoryRawStockUsedKgTx,
  takeFactoryBalesTx,
  transitionFactoryBalesTx,
} from "../server/services/factory/factoryStockState";

let seq = 0;

async function product(w: FactoryWorld) {
  return w.one(`INSERT INTO factory_bale_products (company_id, code, name) VALUES ($1, $2, 'Mix') RETURNING id`, [
    w.companyId,
    `${w.tag}-P${++seq}`,
  ]);
}

async function bale(w: FactoryWorld, productId: number, status: string, deleted = false) {
  return w.one(
    `INSERT INTO factory_bales (company_id, reference_number, product_id, erp_location_id, status, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [w.companyId, `${w.tag}-B${++seq}`, productId, w.locationId, status, deleted ? new Date() : null]
  );
}

const statuses = async (w: FactoryWorld, ids: number[]) =>
  (await w.q(`SELECT id, status FROM factory_bales WHERE id = ANY($1) ORDER BY id`, [ids])).map((r) => r.status);

describe("transitionFactoryBalesTx", () => {
  it("moves only qualifying bales and leaves row history", () =>
    withFactoryWorld(async (w) => {
      const p = await product(w);
      const a = await bale(w, p, "IN_STOCK");
      const b = await bale(w, p, "SOLD");
      const c = await bale(w, p, "IN_STOCK", true);
      const moved = await db.transaction((tx) =>
        transitionFactoryBalesTx(tx, {
          companyId: w.companyId,
          baleIds: [c, b, a, a],
          fromStatuses: ["IN_STOCK"],
          toStatus: "LOST",
          activeOnly: true,
        })
      );
      expect(moved).toEqual([a]);
      expect(await statuses(w, [a, b, c])).toEqual(["LOST", "SOLD", "IN_STOCK"]);
      const history = await w.q(
        `SELECT record_id::int AS id, old_values->>'status' AS old, new_values->>'status' AS new
           FROM factory_row_history WHERE table_name = 'factory_bales' AND op = 'U' AND record_id = ANY($1)`,
        [[a, b, c]]
      );
      expect(history).toEqual([{ id: a, old: "IN_STOCK", new: "LOST" }]);
    }));
});

describe("takeFactoryBalesTx", () => {
  it("takes the oldest bales, then the newest back, and reports a shortfall", () =>
    withFactoryWorld(async (w) => {
      const p = await product(w);
      const ids = [];
      for (let i = 0; i < 4; i += 1) ids.push(await bale(w, p, "IN_STOCK"));
      const take = (
        fromStatus: string,
        toStatus: string,
        count: number,
        opts: { newestFirst?: boolean; requireAll?: boolean } = {}
      ) =>
        db.transaction((tx) =>
          takeFactoryBalesTx(tx, {
            companyId: w.companyId,
            productId: p,
            locationId: w.locationId,
            fromStatus,
            toStatus,
            count,
            ...opts,
          })
        );
      expect(await take("IN_STOCK", "SOLD", 3)).toEqual({ taken: ids.slice(0, 3), available: 3 });
      expect(await take("SOLD", "IN_STOCK", 2, { newestFirst: true })).toEqual({
        taken: [ids[2], ids[1]],
        available: 2,
      });
      expect(await statuses(w, ids)).toEqual(["SOLD", "IN_STOCK", "IN_STOCK", "IN_STOCK"]);
      // All or nothing: three are available, none moves.
      expect(await take("IN_STOCK", "SOLD", 5, { requireAll: true })).toEqual({ taken: [], available: 3 });
      expect(await statuses(w, ids)).toEqual(["SOLD", "IN_STOCK", "IN_STOCK", "IN_STOCK"]);
      expect(await take("IN_STOCK", "SOLD", 5)).toEqual({ taken: ids.slice(1), available: 3 });
    }));
});

describe("changeFactoryRawStockUsedKgTx", () => {
  it("moves used_kg by the signed delta for the company's row only", () =>
    withFactoryWorld(async (w) => {
      const container = await w.one(
        `INSERT INTO factory_containers (company_id, container_number) VALUES ($1, $2) RETURNING id`,
        [w.companyId, `${w.tag}-C${++seq}`]
      );
      const raw = await w.one(
        `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, used_kg) VALUES ($1, $2, 1000, 100) RETURNING id`,
        [w.companyId, container]
      );
      const change = (companyId: number, deltaKg: string) =>
        db.transaction((tx) => changeFactoryRawStockUsedKgTx(tx, { companyId, rawStockId: raw, deltaKg }));
      expect(await change(w.companyId, "250.125")).toBe("350.125");
      expect(await change(w.companyId, "-50.125")).toBe("300.000");
      expect(await change(w.companyId + 100000, "1")).toBeNull();
    }));
});
