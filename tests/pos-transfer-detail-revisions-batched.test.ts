/**
 * GET /api/pos-transfer-detail against the real database in one rolled-back
 * transaction: every revision still lists only its own lines (foreign-company
 * items left out, stored source names used when no location matches), and
 * the revision lines are read in one query however many revisions exist.
 */
import { describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("POS transfer detail revisions", () => {
  it("groups each revision's lines with one revision-item query", () =>
    withFactoryWorld(async (w) => {
      const shop = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Shop') RETURNING id`, [
        w.companyId,
        `${w.tag}SH`,
      ]);
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}X`,
      ]);
      const item = (companyId: number, name: string) =>
        w.one(`INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, $3, 'PCS') RETURNING id`, [
          companyId,
          `${w.tag}-${name}`,
          name,
        ]);
      const cream = await item(w.companyId, "Cream");
      const shirts = await item(w.companyId, "Shirts");
      const foreign = await item(other, "Foreign");
      const voucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id)
         VALUES ($1, $2, 'Stock Transfer', '2026-08-05', 0, $3) RETURNING id`,
        [w.companyId, `${w.tag}T`, w.locationId]
      );
      const transfer = await w.one(
        `INSERT INTO stock_transfer_vouchers (voucher_id, source_location_id, destination_location_id, inventory_applied)
         VALUES ($1, $2, $3, true) RETURNING id`,
        [voucher, w.locationId, shop]
      );
      await w.q(
        `INSERT INTO stock_transfer_items (transfer_id, stock_item_id, source_location_id, quantity, rate, total_amount)
         VALUES ($1, $2, $3, 10, 1, 10)`,
        [transfer, cream, w.locationId]
      );
      const revision = (n: number) =>
        w.one(
          `INSERT INTO stock_transfer_revisions (transfer_id, revision_number, note, optional, created_by, status)
           VALUES ($1, $2, $3, false, $4, 'approved') RETURNING id`,
          [transfer, n, `rev ${n}`, w.userId]
        );
      const line = (revisionId: number, stockItemId: number, sourceLocationId: number | null, stored: string) =>
        w.one(
          `INSERT INTO stock_transfer_revision_items (revision_id, stock_item_id, stock_item_name, source_location_id,
                                                      source_location_name, original_quantity, delta, new_quantity)
           VALUES ($1, $2, 'stored', $3, $4, 10, 1, 11) RETURNING id`,
          [revisionId, stockItemId, sourceLocationId, stored]
        );
      const r1 = await revision(1);
      const r2 = await revision(2);
      const r3 = await revision(3);
      const l1 = await line(r1, cream, w.locationId, "Old yard name");
      await line(r1, foreign, null, "Foreign");
      const l2 = await line(r1, shirts, null, "Stored source");
      const l3 = await line(r2, shirts, shop, "Old shop name");

      let body: { revisions: Array<{ id: number; items: Array<{ id: number; sourceLocationName: string }> }> } = {
        revisions: [],
      };
      const issued = await recordWorldQueries(w.client, async () => {
        body = (await w.agent.get("/api/pos-transfer-detail").query({ voucherId: voucher }).expect(200)).body;
      });
      expect(body.revisions.map((r) => [r.id, r.items.map((i) => [i.id, i.sourceLocationName])])).toEqual([
        [
          r1,
          [
            [l1, "Yard"],
            [l2, "Stored source"],
          ],
        ],
        [r2, [[l3, "Shop"]]],
        [r3, []],
      ]);
      expect(issued.filter((sql) => /from "stock_transfer_revision_items"/i.test(sql))).toHaveLength(1);
    }));
});
