/**
 * The replay safety gate must block exactly the suppliers whose receipt and
 * same-day adjustment have no provable order. Receipts come from the explicit
 * receipt, else the first daybook offload, else the first raw-stock offload.
 */
import { describe, expect, it } from "vitest";
import { findReceiptAdjustmentAmbiguitySupplierIds } from "../server/services/factory/historical-replay/timelineAmbiguityV6";
import { type FactoryWorld, withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-03-10";
const SAME_TIME = `${DAY} 08:00:00`;
const OTHER_TIME = `${DAY} 09:30:00`;

async function insertId(w: FactoryWorld, text: string, params: unknown[]) {
  const [row] = await w.q<{ id: number }>(`${text} RETURNING id`, params);
  return row.id;
}

/** A supplier with one received container and one adjustment on DAY at SAME_TIME. */
async function supplierWithAdjustment(w: FactoryWorld, name: string) {
  const supplierId = await insertId(w, `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, $2)`, [
    w.companyId,
    name,
  ]);
  const containerId = await insertId(
    w,
    `INSERT INTO factory_containers (company_id, container_number, supplier_id, actual_received_kg)
     VALUES ($1, $2, $3, 100)`,
    [w.companyId, `AMB-${name}`, supplierId]
  );
  await w.q(
    `INSERT INTO factory_raw_material_adjustments (company_id, supplier_id, date, kg, type, created_at)
     VALUES ($1, $2, $3, 5, 'ADD', $4)`,
    [w.companyId, supplierId, DAY, SAME_TIME]
  );
  return { supplierId, containerId };
}

const rawStock = (w: FactoryWorld, containerId: number, offloadedAt: string | null, deleted = false) =>
  w.q(
    `INSERT INTO factory_raw_stock (company_id, container_id, offloaded_at, deleted_at)
     VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END)`,
    [w.companyId, containerId, offloadedAt, deleted]
  );

const daybookOffload = (w: FactoryWorld, containerId: unknown, date: string) =>
  w.q(
    `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, meta_json)
     VALUES ($1, $2, 'OFFLOAD_RAW_STOCK', 'offload', $3)`,
    [w.companyId, date, JSON.stringify({ containerId })]
  );

describe("Historical Replay receipt-adjustment ambiguity (database)", () => {
  it("blocks only suppliers whose same-day order cannot be proven", () =>
    withFactoryWorld(async (w) => {
      const rawSameTime = await supplierWithAdjustment(w, "raw-same-time");
      await rawStock(w, rawSameTime.containerId, SAME_TIME);

      const rawOrdered = await supplierWithAdjustment(w, "raw-ordered");
      await rawStock(w, rawOrdered.containerId, OTHER_TIME);

      // No raw stock row: the daybook gives the day but no time to compare.
      const daybookOnly = await supplierWithAdjustment(w, "daybook-only");
      await daybookOffload(w, String(daybookOnly.containerId), DAY);

      // The first daybook offload decides the day, ahead of the raw-stock date.
      const daybookEarlier = await supplierWithAdjustment(w, "daybook-earlier");
      await rawStock(w, daybookEarlier.containerId, SAME_TIME);
      await daybookOffload(w, daybookEarlier.containerId, DAY);
      await daybookOffload(w, daybookEarlier.containerId, "2026-03-02");

      const deletedStock = await supplierWithAdjustment(w, "deleted-stock");
      await rawStock(w, deletedStock.containerId, SAME_TIME, true);

      // An explicit receipt replaces the fallback dates entirely.
      const explicitReceipt = await supplierWithAdjustment(w, "explicit-receipt");
      await rawStock(w, explicitReceipt.containerId, SAME_TIME);
      await w.q(
        `INSERT INTO factory_container_receipts
           (company_id, container_id, cumulative_received_kg, receipt_date, received_kg, created_at)
         VALUES ($1, $2, 100, $3, 100, $4)`,
        [w.companyId, explicitReceipt.containerId, DAY, OTHER_TIME]
      );

      // Offload rows without a usable container id are ignored, not an error.
      await daybookOffload(w, "abc", DAY);
      await daybookOffload(w, null, DAY);

      const executor = {
        query: async <T>(text: string, params?: unknown[]) => ({ rows: await w.q<T>(text, params) }),
      };
      expect(await findReceiptAdjustmentAmbiguitySupplierIds(executor, w.companyId)).toEqual(
        [rawSameTime.supplierId, daybookOnly.supplierId].sort((a, b) => a - b)
      );
    }));
});
