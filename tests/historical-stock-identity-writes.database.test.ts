import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import {
  sourceStockIds,
  type HistoricalStockWriteCache,
} from "../server/services/intercompany/payment-core/applyHistoricalOtwStockMetadata";
import type { HistoricalStockAssignment } from "../server/services/intercompany/payment-core/historicalOtwStockMapping";
import { withReportWorld } from "./helpers/reportCaseWorld";

type World = Parameters<Parameters<typeof withReportWorld>[0]>[0];
const newCache = (): HistoricalStockWriteCache => ({ created: new Map(), groups: new Map(), aliases: new Map() });

function helpers(w: World) {
  const claim = (over: Partial<HistoricalStockAssignment> = {}): HistoricalStockAssignment => ({
    originalPoLineId: 1,
    erpStockItemId: 5,
    erpCompanyId: 6,
    originalItemName: "Old cotton",
    historicalNameDiffers: false,
    propertiesStockItemId: null,
    code: `${w.tag}C`,
    name: "Cotton",
    uom: "BALE",
    aliases: [],
    group: null,
    ...over,
  });
  const write = (rows: HistoricalStockAssignment[], cache = newCache()) =>
    db.transaction((tx) => sourceStockIds(tx, rows, w.companyId, cache));
  const refused = async (message: string, sql: string, params: unknown[], over: Partial<HistoricalStockAssignment>) => {
    await w.q("SAVEPOINT attempt");
    if (sql) await w.q(sql, params);
    await expect(write([claim(over)])).rejects.toThrow(message);
    await w.q("ROLLBACK TO SAVEPOINT attempt");
  };
  const item = async (id: number) =>
    (
      await w.q(
        `SELECT i.code, i.opening_qty::float AS qty, g.name AS "group", c.name AS category
           FROM stock_items i LEFT JOIN stock_groups g ON g.id = i.stock_group_id
           LEFT JOIN stock_categories c ON c.id = i.category_id WHERE i.id = $1`,
        [id]
      )
    )[0];
  return { claim, write, refused, item };
}

describe("writing the stock identity of historical orders into the receiving company", () => {
  it("creates group, category, item and barcode once and reuses them for the next line and run", async () => {
    await withReportWorld(async (w) => {
      const { claim, write, item } = helpers(w);
      const row = claim({
        group: { code: "W", name: "Winter" },
        category: "Tops",
        aliases: [`${w.tag}A`, `${w.tag}A`],
      });
      const cache = newCache();
      const ids = await write([row, { ...row, originalPoLineId: 2 }], cache);
      const id = Number(ids.get(1));
      expect(ids.get(2)).toBe(id);
      expect(await item(id)).toEqual({ code: `${w.tag}C`, qty: 0, group: "Winter", category: "Tops" });
      const again = await write([{ ...row, propertiesStockItemId: id, group: { code: " w ", name: "winter" } }]);
      expect(again.get(1)).toBe(id);
      const [count] = await w.q(
        `SELECT (SELECT count(*)::int FROM stock_groups WHERE company_id = $1) AS groups,
                (SELECT count(*)::int FROM stock_categories WHERE company_id = $1) AS categories,
                (SELECT count(*)::int FROM stock_items WHERE company_id = $1) AS items,
                (SELECT count(*)::int FROM stock_item_code_aliases WHERE company_id = $1) AS aliases`,
        [w.companyId]
      );
      expect(count).toEqual({ groups: 1, categories: 1, items: 1, aliases: 1 });
    });
  });

  it("puts an ungrouped item into the group, but never moves it from another group", async () => {
    await withReportWorld(async (w) => {
      const { claim, write, item } = helpers(w);
      const id = Number((await write([claim()])).get(1));
      await write([claim({ propertiesStockItemId: id, group: { code: "W", name: "Winter" } })]);
      expect(await item(id)).toMatchObject({ group: "Winter" });
      await expect(write([claim({ propertiesStockItemId: id, group: { code: "S", name: "Summer" } })])).rejects.toThrow(
        "Properties item group changed for"
      );
    });
  });

  it("refuses groups, categories, codes and barcodes that no longer match", async () => {
    await withReportWorld(async (w) => {
      const { claim, write, refused } = helpers(w);
      const group = { code: "W", name: "Winter" };
      const newGroup = "INSERT INTO stock_groups (company_id, code, name, active) VALUES ($1, $2, $3, $4)";
      await refused("stock group changed: W", newGroup, [w.companyId, "W", "Wool", true], { group });
      await refused("stock group changed: W", newGroup, [w.companyId, "W", "Winter", false], { group });
      await refused(
        "stock group changed: W",
        "INSERT INTO stock_groups (company_id, code, name) VALUES ($1, 'W', 'Winter'), ($1, 'w', 'Winter')",
        [w.companyId],
        { group }
      );
      const newCategory = "INSERT INTO stock_categories (company_id, name, active) VALUES ($1, $2, $3)";
      await refused("stock category changed: Tops", newCategory, [w.companyId, "tops", true], { category: "Tops" });
      await refused("stock category changed: Tops", newCategory, [w.companyId, "Tops", false], { category: "Tops" });

      const id = Number((await write([claim({ aliases: [`${w.tag}A`] })])).get(1));
      await refused("Properties stock identity changed", "", [], {});
      await refused("Properties stock identity changed", "", [], { code: `${w.tag}a` });
      const exact = "Properties stock identity changed or requires exact metadata mapping";
      for (const over of [{ code: "X" }, { name: "Wool" }, { uom: "KG" }, { category: "Tops" }])
        await refused(exact, "", [], { propertiesStockItemId: id, ...over });
      await refused(exact, "UPDATE stock_items SET active = false WHERE id = $1", [id], { propertiesStockItemId: id });
      await refused(exact, "UPDATE stock_items SET deleted_at = now() WHERE id = $1", [id], {
        propertiesStockItemId: id,
      });
      await refused(exact, "", [], { propertiesStockItemId: 2_000_000_000 });

      const taken = "Properties stock alias changed ownership";
      await refused(taken, "", [], { code: "OTHER", aliases: [`${w.tag}A`] });
      await refused(taken, "", [], { code: "OTHER", aliases: [`${w.tag}c`] });
      const cache = newCache();
      cache.aliases.set(`${w.tag}B`.toLowerCase(), id + 1);
      await expect(write([claim({ propertiesStockItemId: id, aliases: [`${w.tag}B`] })], cache)).rejects.toThrow(
        "Properties stock alias has multiple owners"
      );
      await write([claim({ propertiesStockItemId: id, aliases: [`${w.tag}C`] })]);
      expect(await w.q("SELECT alias_code FROM stock_item_code_aliases WHERE company_id = $1", [w.companyId])).toEqual([
        { alias_code: `${w.tag}A` },
      ]);
    });
  });

  it("records where a split item came from and refuses opening stock, barcodes or another origin", async () => {
    await withReportWorld(async (w) => {
      const { claim, write, refused } = helpers(w);
      const scopedIdentity = {
        code: "0007",
        name: "Cotton",
        uom: "BALE",
        aliases: ["1"],
        group: null,
        groupId: null,
        categoryId: null,
      };
      const row = claim({ scopedIdentity });
      const cache = newCache();
      const id = Number((await write([row, { ...row, originalPoLineId: 2 }], cache)).get(1));
      const saved = { ...row, propertiesStockItemId: id };
      await write([saved]);
      const events = await w.q(
        "SELECT source_reference, payload->'original'->>'code' AS code FROM intercompany_audit_events WHERE source_company_id = $1",
        [w.companyId]
      );
      expect(events).toEqual([{ source_reference: "6:5", code: "0007" }]);
      await refused("source provenance changed", "", [], {
        ...saved,
        scopedIdentity: { ...scopedIdentity, code: "0008" },
      });
      const zero = "must have zero opening values and no public barcode aliases";
      await refused(zero, "", [], { ...saved, aliases: ["A"] });
      for (const column of ["opening_qty", "opening_rate", "opening_value"])
        await refused(zero, `UPDATE stock_items SET ${column} = 1 WHERE id = $1`, [id], saved);
    });
  });
});
