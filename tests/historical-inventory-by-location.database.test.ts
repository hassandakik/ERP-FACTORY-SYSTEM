/**
 * Stock as of a past date for several locations is read in one pass over the
 * documents. Every location must hold exactly the quantity and value its own
 * single-location reconstruction gives, and only rows that are zero there may
 * be left out.
 */
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { sumMoney } from "../server/lib/money";
import {
  calculateHistoricalInventoryByLocation,
  calculateHistoricalLocationInventory,
} from "../server/services/helpers/inventoryHistoryHelpers";
import { companyStockValuationAsOf } from "../server/services/inventory/stock-valuation/stockValuation";
import { getStockInSalesReport } from "../server/services/reports/stockInSalesReportService";
import { returnedIds } from "./helpers/mixedVoucherLedger";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const DAYS = ["2025-02-28", "2025-06-15", "2025-12-31"];
let sequence = 0;

/** A company with stock documents of every kind, some of them deleted or optional. */
async function stockCompany(client: PoolClient) {
  const tag = `HI${process.pid}${Date.now().toString(36)}${++sequence}`.toUpperCase().slice(-12);
  const [companyId] = await returnedIds(
    client.query(
      `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
      [tag]
    )
  );
  const locations = await returnedIds(
    client.query(
      `INSERT INTO locations (company_id, code, name) SELECT $1, $2::text || n, 'Store ' || n FROM generate_series(1, 4) n
     RETURNING id`,
      [companyId, tag]
    )
  );
  const items = await returnedIds(
    client.query(
      `INSERT INTO stock_items (company_id, code, name, uom) SELECT $1, $2::text || n, 'Item ' || n, 'PCS'
       FROM generate_series(1, 12) n RETURNING id`,
      [companyId, tag]
    )
  );
  const [supplier] = await returnedIds(
    client.query(
      `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Supplier', 's@example.test') RETURNING id`,
      [companyId, tag]
    )
  );
  // Rows are written as history left them; today's posting guards are not under test.
  await client.query("SET LOCAL session_replication_role = replica");
  // The fourth location holds no stored row; item 12 is never stored anywhere.
  await client.query(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     SELECT $1, ($2::int[])[l], ($3::int[])[i], (l * 31 + i * 17) % 40 - 8, 3.5, ((l * 53 + i * 29) % 900)::numeric / 7 - 20
       FROM generate_series(1, 3) l, generate_series(1, 11) i`,
    [companyId, locations, items]
  );
  const documents = await client.query<{ id: number; n: number }>(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, effective_date, total_amount, optional,
                           deleted_at, location_id)
     SELECT $1, $2::text || '-' || n, (ARRAY['Sales', 'Credit Note', 'Debit Note', 'Stock Transfer', 'Stock Adjustment'])[1 + n % 5],
            DATE '2025-01-01' + n, CASE WHEN n % 6 = 0 THEN DATE '2025-01-01' + (n * 5) % 330 END, 10,
            n % 9 = 0, CASE WHEN n % 14 = 0 THEN now() END, ($3::int[])[1 + (n / 5) % 4]
       FROM generate_series(1, 330) n RETURNING id, split_part(voucher_number, '-', 2)::int AS n`,
    [companyId, tag, locations]
  );
  const args = [documents.rows.map((row) => row.id), documents.rows.map((row) => row.n)];
  await client.query(
    `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, cost_price, selling_price, total_cost, total_sales, profit, value_moved)
     SELECT v.id, ($3::int[])[1 + (n + l * 5) % 12], n % 7 + 0.125 * l, 2.5, 4, n % 7 * 2.5, 9, 1,
            CASE n % 3 WHEN 0 THEN n % 5 - 1.25 WHEN 1 THEN n % 11 END
       FROM unnest($1::int[], $2::int[]) v(id, n), generate_series(1, 2) l WHERE n % 5 = 0`,
    [...args, items]
  );
  await client.query(
    `INSERT INTO credit_note_items (voucher_id, location_id, stock_item_id, quantity, rate, total_value, inventory_cost, value_moved)
     SELECT v.id, ($4::int[])[1 + (n + l) % 4], ($3::int[])[1 + (n * l) % 12], 1 + n % 3, 4, 12, 2.75,
            CASE WHEN n % 2 = 0 THEN 6.5 END
       FROM unnest($1::int[], $2::int[]) v(id, n), generate_series(1, 2) l WHERE n % 5 IN (1, 2)`,
    [...args, items, locations]
  );
  await client.query(
    `WITH t AS (
       INSERT INTO stock_transfer_vouchers (voucher_id, destination_location_id)
       SELECT id, ($4::int[])[1 + n % 4] FROM unnest($1::int[], $2::int[]) v(id, n) WHERE n % 5 = 3 RETURNING id, voucher_id
     )
     INSERT INTO stock_transfer_items (transfer_id, stock_item_id, source_location_id, quantity, rate, total_amount, value_moved)
     SELECT t.id, ($3::int[])[1 + (n + l) % 12], ($4::int[])[1 + (n + l) % 4], l + 0.5, 3, 3 * l + 1.5,
            CASE WHEN n % 2 = 0 THEN 7.77 END
       FROM t JOIN unnest($1::int[], $2::int[]) v(id, n) ON v.id = t.voucher_id, generate_series(1, 2) l`,
    [...args, items, locations]
  );
  await client.query(
    `WITH a AS (
       INSERT INTO stock_adjustment_vouchers (voucher_id, location_id, adjustment_type)
       SELECT id, ($4::int[])[1 + (n / 5) % 4], (ARRAY['Production', 'Consumption', 'Mixed'])[1 + n % 3]
         FROM unnest($1::int[], $2::int[]) v(id, n) WHERE n % 5 = 4 RETURNING id, voucher_id
     )
     INSERT INTO stock_adjustment_items (adjustment_id, stock_item_id, quantity, rate, total_amount)
     SELECT a.id, ($3::int[])[1 + (n * 3 + l) % 12], n % 9 - 4, 2, 6.01
       FROM a JOIN unnest($1::int[], $2::int[]) v(id, n) ON v.id = a.voucher_id, generate_series(1, 2) l`,
    [...args, items, locations]
  );
  await client.query(
    `WITH c AS (
       INSERT INTO containers (company_id, container_number, import_date, supplier_id, offload_date)
       SELECT $1, $2::text || n, '2025-01-01', $5, CASE WHEN n % 3 <> 0 THEN DATE '2025-01-20' + n * 30 END
         FROM generate_series(1, 9) n RETURNING id, substr(container_number, length($2::text) + 1)::int AS n
     ), o AS (
       INSERT INTO container_offloads (container_id, location_id, additional_cost_per_bale, total_bales, offloaded_at, optional)
       SELECT id, ($4::int[])[1 + n % 4], 0, 10, DATE '2025-01-22' + n * 30, n = 7 FROM c RETURNING id
     )
     INSERT INTO container_offload_items (offload_id, stock_item_id, quantity, rate, total_value)
     SELECT o.id, ($3::int[])[1 + (o.id + l) % 12], CASE WHEN l = 3 THEN -2 ELSE 12.5 END, 5, CASE WHEN l = 3 THEN -10 ELSE 61.2 END
       FROM o, generate_series(1, 3) l`,
    [companyId, tag, items, locations, supplier]
  );
  await client.query(
    `INSERT INTO inventory_value_movements (company_id, location_id, stock_item_id, movement_date, source_id, source_number,
                                            source_type, value_delta, quantity_delta)
     SELECT $1, ($2::int[])[1 + n % 4], CASE WHEN n % 8 <> 0 THEN ($3::int[])[1 + n % 12] END, DATE '2025-01-05' + n * 8,
            $4::text || n, 'M' || n, 'quick-adjustment', n % 13 - 5.5, CASE WHEN n % 3 = 0 THEN n % 5 END
       FROM generate_series(1, 40) n`,
    [companyId, locations, items, tag]
  );
  await client.query("SET LOCAL session_replication_role = origin");
  return { companyId, locations, items };
}

describe("historical inventory for several locations at once", () => {
  it("holds each location's own quantities and values, leaving out only zero rows", () =>
    withRolledBackPool(async (client) => {
      const own = await stockCompany(client);
      const foreign = await stockCompany(client);
      for (const { companyId, locations } of [own, foreign]) {
        for (const day of DAYS) {
          // Another company's location and a repeated id must change nothing.
          const requested = [...locations, locations[0], own.locations[0], foreign.locations[1]];
          const together = await calculateHistoricalInventoryByLocation(requested, companyId, day);
          for (const locationId of new Set(requested)) {
            const alone = await calculateHistoricalLocationInventory(locationId, companyId, day);
            if (locations.includes(locationId)) expect(alone.length).toBeGreaterThan(0);
            else expect(alone).toEqual([]);
            const found = new Map((together.get(locationId) ?? []).map((row) => [row.stockItemId, row]));
            for (const row of alone) {
              const batched = found.get(row.stockItemId);
              if (batched) {
                expect({ ...batched, averageRate: "" }).toEqual({ ...row, averageRate: "" });
                found.delete(row.stockItemId);
              } else {
                expect([row.quantity, row.totalValue]).toEqual(["0", "0"]);
              }
            }
            expect(found.size).toBe(0);
          }
        }
      }
    }));

  it("gives an empty list, and a zero value, to locations of a company without any stock", () =>
    withRolledBackPool(async (client) => {
      const { rows: companies } = await client.query<{ id: number }>(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ('HINOSTOCK', 'No stock', 'erp', 'USD')
         RETURNING id`
      );
      const { rows: locations } = await client.query<{ id: number }>(
        `INSERT INTO locations (company_id, code, name) SELECT $1, 'HINOSTOCK' || n, 'Empty ' || n
           FROM generate_series(1, 2) n RETURNING id`,
        [companies[0].id]
      );
      const ids = locations.map((row) => row.id);
      expect(await calculateHistoricalInventoryByLocation(ids, companies[0].id, DAYS[0])).toEqual(
        new Map(ids.map((id) => [id, []]))
      );
      const valuation = await companyStockValuationAsOf(db, companies[0].id, DAYS[0]);
      expect(valuation.locations.map((row) => Number(row.value))).toEqual([0, 0]);
    }));

  it("reads nothing for no locations", async () => {
    expect((await calculateHistoricalInventoryByLocation([], 1, DAYS[0])).size).toBe(0);
  });

  it("values the company and opens the stock report from the same rows", () =>
    withRolledBackPool(async (client) => {
      const { companyId, locations } = await stockCompany(client);
      for (const day of DAYS) {
        const alone = [];
        for (const id of locations) alone.push(await calculateHistoricalLocationInventory(id, companyId, day));
        const valuation = await companyStockValuationAsOf(db, companyId, day);
        const counted = alone.map((rows) =>
          sumMoney(rows.filter((row) => Number(row.quantity) > 0).map((row) => Math.max(Number(row.totalValue), 0)))
        );
        expect(valuation.locations.map((row) => Number(row.value))).toEqual(
          counted.map((value) => Number(value.toFixed(2)))
        );

        const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
        const report = await getStockInSalesReport({
          companyId,
          startDate: next,
          endDate: next,
          grouping: "monthly",
          // A repeated location counts twice, as it did when each was read alone.
          locationIds: [...locations, locations[0]],
          stockGroupIds: [],
          profitFilter: "all",
        });
        const opening = [...alone, alone[0]].flat();
        expect(report.rows[0].openingStockQty).toBeCloseTo(sumMoney(opening.map((row) => row.quantity)).toNumber(), 3);
        expect(report.rows[0].openingStockValue).toBeCloseTo(
          sumMoney(opening.map((row) => row.totalValue)).toNumber(),
          2
        );
      }
    }));
});
