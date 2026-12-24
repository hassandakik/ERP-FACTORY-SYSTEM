/**
 * Stock item changes made on an offline PC, applied in the cloud together,
 * and held for a reviewer when the cloud item changed or is gone.
 */
import { describe, expect, it } from "vitest";

import { phase9StockItemEditApplyHandler } from "../server/edge/stockItemEditApply";
import {
  PHASE9_STOCK_ITEM_CHANGED_CONFLICT,
  phase9StockItemEditEnvelope,
  type Phase9StockItemChange,
} from "../server/edge/stockItemEditEnvelope.mjs";
import { rowInserter } from "./helpers/insertRow";
import { expectHeld, PC_SITE, pcActor, pcEvent } from "./helpers/pcEvents";
import { MISSING_ID } from "./helpers/routeReplies";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const base = { overrideConflicts: [], siteId: PC_SITE };

describe("stock items edited on an offline PC", () => {
  it("applies status, group, price and extra code together, and reads each back", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const item = async (code: string) =>
        insert("stock_items", { company_id: w.companyId, code, name: code, uom: "BALE", selling_price: "10" });
      const id = await item("OFFA");
      const other = await item("OFFB");
      const group = await insert("stock_groups", { company_id: w.companyId, code: "SHOES", name: "Shoes" });
      const event = (changes: Phase9StockItemChange[]) =>
        pcEvent(
          w,
          phase9StockItemEditEnvelope({
            ...pcActor(w),
            localEditId: 81,
            route: "PATCH /api/stock-items/:id",
            changes,
          })
        );
      const change = (field: string, before: string | null, after: string): Phase9StockItemChange => ({
        target: "item",
        stockItemId: id,
        code: "OFFA",
        field,
        before,
        after,
      });
      const alias = (stockItemId: number, code: string): Phase9StockItemChange => ({
        target: "alias",
        stockItemId,
        code,
        field: "aliasCode",
        before: null,
        after: "ALT-1",
      });
      const handler = phase9StockItemEditApplyHandler;
      const edit = event([
        change("active", "true", "false"),
        change("stockGroupId", null, String(group)),
        {
          target: "location-price",
          stockItemId: id,
          code: "OFFA",
          field: "sellingPrice",
          locationId: w.locationId,
          before: null,
          after: "12.5",
        },
        alias(id, "OFFA"),
      ]);
      const applied = await handler.apply(w.client, edit, base);
      expect(applied).toEqual({ outcome: "cloud-applied", cloudRef: id, businessDate: DAY });
      expect(await handler.verify(w.client, edit, applied)).toBe(true);
      expect(await handler.verify(w.client, edit, { ...applied, cloudRef: other })).toBe(false);
      expect(await w.q("SELECT active, stock_group_id FROM stock_items WHERE id = $1", [id])).toEqual([
        { active: false, stock_group_id: group },
      ]);
      expect(await handler.apply(w.client, edit, base)).toEqual({ ...applied, outcome: "already-present" });

      const back = event([change("name", "Old", "New")]);
      await expectHeld(handler.apply(w.client, back, base), PHASE9_STOCK_ITEM_CHANGED_CONFLICT, {
        changed: [{ stockItemId: id, field: "name", lan: "Old", cloud: "OFFA" }],
        count: 1,
      });
      expect(await handler.verify(w.client, back, applied)).toBe(false);
      await expectHeld(handler.apply(w.client, event([alias(other, "OFFB")]), base), "PHASE9_STOCK_ALIAS_TAKEN", {
        aliasCode: "ALT-1",
        cloudStockItemId: id,
      });
      await expectHeld(handler.apply(w.client, event([alias(MISSING_ID, "GONE")]), base), "PHASE9_STOCK_ITEM_MISSING", {
        stockItemId: MISSING_ID,
        code: "GONE",
        cloudCode: null,
      });
      await expectHeld(
        handler.apply(w.client, event([change("stockGroupId", String(group), String(MISSING_ID))]), base),
        "PHASE9_STOCK_ITEM_REFERENCE_MISSING",
        { table: "stock_groups", id: MISSING_ID }
      );
    });
  });
});
