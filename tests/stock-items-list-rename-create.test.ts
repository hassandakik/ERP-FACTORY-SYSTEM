/**
 * Stock item list filters, bulk rename by code and create
 * (server/routes/stock/groups-items/items.ts), in one rolled-back company.
 *
 * Pinned: the paginated list filters by group, grade, category ("none" means
 * unset) and active state; a rename upload is refused whole (and renames
 * nothing) when it has a blank or over-long cell or repeats a code
 * case-insensitively, and otherwise renames only items whose name differs,
 * auditing each; a create needs a stock group and an unused code, stores the
 * opening value as quantity x rate, and maps a database failure to a
 * master-data error with nothing written. (The 5,000-row rename cap needs a
 * body over the test app's 100 kb limit, so it is not exercised here.)
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function catalogue(w: FactoryWorld) {
  const named = (table: string, name: string, extra = "") =>
    w.one(
      `INSERT INTO ${table} (company_id, name${extra ? ", code" : ""}) VALUES ($1, $2${extra ? ", $3" : ""}) RETURNING id`,
      [w.companyId, name, ...(extra ? [extra] : [])]
    );
  const groupA = await named("stock_groups", "Shoes", `${w.tag}-GA`);
  const groupB = await named("stock_groups", "Bags", `${w.tag}-GB`);
  const grade = await named("stock_grades", "A");
  const category = await named("stock_categories", "Retail");
  const item = (code: string, group: number, gradeId: number | null, categoryId: number | null, active = true) =>
    w.one(
      `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id, grade_id, category_id, active)
       VALUES ($1, $2::varchar, $2::text, 'PCS', $3, $4, $5, $6) RETURNING id`,
      [w.companyId, `${w.tag}-${code}`, group, gradeId, categoryId, active]
    );
  const ids = {
    graded: await item("G", groupA, grade, category),
    plain: await item("P", groupA, null, null),
    retired: await item("R", groupB, null, category, false),
  };
  return { groupA, groupB, grade, category, ids };
}

const listIds = async (w: FactoryWorld, query: Record<string, string>) => {
  const res = await w.agent.get("/api/stock-items").query({ page: "1", pageSize: "50", ...query });
  expect(res.status).toBe(200);
  return (res.body.data as { id: number }[]).map((r) => r.id).sort((a, b) => a - b);
};

describe("stock item list filters", () => {
  it("filters by group, grade, category and active state", () =>
    withFactoryWorld(async (w) => {
      const { groupA, groupB, grade, category, ids } = await catalogue(w);
      const sorted = (...xs: number[]) => xs.sort((a, b) => a - b);
      expect(await listIds(w, { stockGroupId: "all" })).toEqual(sorted(ids.graded, ids.plain, ids.retired));
      expect(await listIds(w, { stockGroupId: String(groupB) })).toEqual([ids.retired]);
      expect(await listIds(w, { stockGroupId: String(groupA), gradeId: "none" })).toEqual([ids.plain]);
      expect(await listIds(w, { gradeId: String(grade) })).toEqual([ids.graded]);
      expect(await listIds(w, { gradeId: "all", categoryId: "none" })).toEqual([ids.plain]);
      expect(await listIds(w, { categoryId: String(category) })).toEqual(sorted(ids.graded, ids.retired));
      expect(await listIds(w, { categoryId: "all", active: "true" })).toEqual(sorted(ids.graded, ids.plain));
      expect(await listIds(w, { active: "false" })).toEqual([ids.retired]);
    }));
});

describe("bulk rename by code", () => {
  const rename = (w: FactoryWorld, rows: unknown[]) =>
    w.agent.post("/api/stock-items/update-names-by-code").send({ rows });
  const names = async (w: FactoryWorld) =>
    (await w.q(`SELECT code, name FROM stock_items WHERE company_id = $1 ORDER BY code`, [w.companyId])).map(
      (r) => `${r.code}=${r.name}`
    );

  it("refuses a blank, over-long or duplicated upload and renames nothing", () =>
    withFactoryWorld(async (w) => {
      await catalogue(w);
      const before = await names(w);
      const invalid = await rename(w, [
        { code: `${w.tag}-G`, newName: "ok" },
        { code: null, newName: "x" },
        { code: `${w.tag}-P` },
        { code: `${w.tag}-R`, newName: "n".repeat(501) },
      ]);
      expect(invalid.status).toBe(400);
      expect(invalid.body.invalidRows).toEqual([2, 3, 4]);
      const duplicated = await rename(w, [
        { code: `${w.tag}-G`, newName: "one" },
        { code: `${w.tag}-g`.toLowerCase(), newName: "two" },
      ]);
      expect(duplicated.status).toBe(400);
      expect(duplicated.body.duplicateCodes).toEqual([`${w.tag}-g`.toLowerCase()]);
      expect(await names(w)).toEqual(before);
      expect(
        await w.q(`SELECT 1 FROM audit_log WHERE company_id = $1 AND table_name = 'stock_items'`, [w.companyId])
      ).toEqual([]);
    }));

  it("renames changed items only and audits each rename", () =>
    withFactoryWorld(async (w) => {
      const { ids } = await catalogue(w);
      const res = await rename(w, [
        { code: ` ${w.tag}-G `.toLowerCase(), newName: "Graded Shoe" },
        { code: `${w.tag}-P`, newName: `${w.tag}-P` },
        { code: `${w.tag}-MISSING`, newName: "Nothing" },
      ]);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ updated: 1, unchanged: 1, notFound: 1, notFoundCodes: [`${w.tag}-MISSING`] });
      expect((await w.q(`SELECT name FROM stock_items WHERE id = $1`, [ids.graded]))[0].name).toBe("Graded Shoe");
      const audits = await w.q(
        `SELECT record_id, changes FROM audit_log WHERE company_id = $1 AND table_name = 'stock_items'`,
        [w.companyId]
      );
      expect(audits).toEqual([{ record_id: ids.graded, changes: { name: { old: `${w.tag}-G`, new: "Graded Shoe" } } }]);
    }));
});

describe("create stock item", () => {
  const create = (w: FactoryWorld, body: Record<string, unknown>) =>
    w.agent.post("/api/stock-items").send({ name: "Sneaker", uom: "PCS", ...body });
  const count = async (w: FactoryWorld) =>
    (await w.q(`SELECT 1 FROM stock_items WHERE company_id = $1`, [w.companyId])).length;

  it("refuses a missing group, a used code and a database failure without writing", () =>
    withFactoryWorld(async (w) => {
      const { groupA } = await catalogue(w);
      const before = await count(w);
      const noGroup = await create(w, { code: `${w.tag}-NEW` });
      expect(noGroup.status).toBe(400);
      expect(noGroup.body.message).toBe("Stock Group is required. Please select a valid stock group.");
      const used = await create(w, { code: `${w.tag}-G`, stockGroupId: groupA });
      expect(used.status).toBe(400);
      expect(used.body.message).toBe("Stock item code already exists in this company");
      // stock_items.code is varchar(50): the database refuses a longer code.
      const tooLong = await create(w, { code: `${w.tag}-${"X".repeat(60)}`, stockGroupId: groupA });
      expect(tooLong.status).toBe(500);
      expect(tooLong.body.code).toBe("MASTER_DATA_DATABASE_ERROR");
      expect(await count(w)).toBe(before);
    }));

  it("stores the opening value as quantity x rate and audits the create", () =>
    withFactoryWorld(async (w) => {
      const { groupA } = await catalogue(w);
      const res = await create(w, { code: `${w.tag}-OPEN`, stockGroupId: groupA, openingQty: "3", openingRate: "2.5" });
      expect(res.status).toBe(201);
      expect(Number(res.body.openingValue)).toBe(7.5);
      const bare = await create(w, { code: `${w.tag}-BARE`, stockGroupId: groupA, openingQty: "3" });
      expect(bare.status).toBe(201);
      expect(Number(bare.body.openingValue ?? 0)).toBe(0);
      const [audit] = await w.q(
        `SELECT changes FROM audit_log WHERE company_id = $1 AND table_name = 'stock_items' AND record_id = $2`,
        [w.companyId, bare.body.id]
      );
      expect(audit.changes).toMatchObject({ code: { new: `${w.tag}-BARE` }, openingQty: { new: "3.000" } });
    }));
});
