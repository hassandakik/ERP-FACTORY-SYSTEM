/**
 * The bales list serves newest-first pages from factory_bales_company_newest_idx
 * and runs its punctuation-insensitive search behind a cheap condition. Rows,
 * order and totals must be what a plain read of the table gives.
 */
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { normalizeSearchText } from "@shared/searchNormalization";
import { separatorInsensitiveTextMatch } from "../server/lib/separatorInsensitiveTextMatch";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { manifestEntry } from "./helpers/schemaManifest";

const STORED = [
  null,
  "",
  "REF300012",
  "ref-300 012",
  "R.E.F/3-0-0-0-1-2",
  "AB-12 Jeans",
  "ab12jeans",
  "12AB",
  "50% off_sale",
  "50 off sale",
  "back\\slash",
  "Été 12",
  "ملابس 12",
  "İstanbul K12",
  "\u212A12 kelvin",
  "a\nb",
];
const SEARCHES = [
  "REF300012", "ref 300012", "300-012", "ab12", "AB 12", "ab-12", "jeans12", "12", "50%", "f_s", "off sale", "k\\s",
  "back\\", "%", "_", "--", ".", "été", "ملابس", "i", "istanbul", "k12", "K12", "ab", "zzz", " ",
]; // prettier-ignore

async function seedBales(w: FactoryWorld) {
  const other = await w.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [`${w.tag}O`]);
  const product = await w.one(
    `INSERT INTO factory_bale_products (company_id, code, article_code, name) VALUES ($1,$2,'TR-900','Winter Coats') RETURNING id`,
    [w.companyId, `${w.tag}P`]
  );
  const bale = (company: number, ref: string, created: string, deleted = false, productId: number | null = null) =>
    w.one(
      `INSERT INTO factory_bales (company_id, reference_number, status, created_at, product_id, stock_entry_date)
       VALUES ($1,$2,CASE WHEN $4 THEN 'DELETED' ELSE 'IN_STOCK' END,$3,$5,'2026-05-01') RETURNING id`,
      [company, ref, created, deleted, productId]
    );
  const ids: number[] = [];
  // Several bales share a creation time, so the id decides their order.
  for (let i = 0; i < 9; i++) {
    ids.push(
      await bale(w.companyId, `REF90000${i}`, `2026-05-0${1 + (i % 3)}T08:00:00Z`, false, i === 4 ? product : null)
    );
  }
  await bale(w.companyId, "REF900009", "2026-05-09T08:00:00Z", true);
  await bale(other, "REF900001", "2026-05-09T08:00:00Z");
  const newestFirst = ids
    .map((id, i) => ({ id, day: i % 3 }))
    .sort((a, b) => b.day - a.day || b.id - a.id)
    .map((row) => row.id);
  return { ids, newestFirst };
}

describe("factory bales list", () => {
  it("has the newest-first and production-date indexes in the schema manifest", () => {
    expect(manifestEntry("index", "public.factory_bales_company_newest_idx")).toBeTruthy();
    expect(manifestEntry("index", "public.factory_bales_company_production_date_idx")).toBeTruthy();
  });

  it("returns every page newest first with the full total, without deleted or foreign bales", () =>
    withFactoryWorld(async (w) => {
      const { newestFirst } = await seedBales(w);
      for (const page of [1, 2, 3, 4]) {
        const res = await w.agent.get("/api/factory/bales").query({ page, limit: 4 }).expect(200);
        expect(res.body.items.map((row: { bale: { id: number } }) => row.bale.id)).toEqual(
          newestFirst.slice((page - 1) * 4, page * 4)
        );
        expect(res.body.total).toBe(9);
      }
    }));

  it("finds bales by reference with or without punctuation and by linked product", () =>
    withFactoryWorld(async (w) => {
      const { ids, newestFirst } = await seedBales(w);
      const found = async (search: string) => {
        const res = await w.agent.get("/api/factory/bales").query({ page: 1, limit: 50, search }).expect(200);
        expect(res.body.total).toBe(res.body.items.length);
        return res.body.items.map((row: { bale: { id: number } }) => row.bale.id);
      };
      expect(await found("ref 900-00")).toEqual(newestFirst);
      expect(await found("REF900002")).toEqual([ids[2]]);
      expect(await found("winter-coats")).toEqual([ids[4]]);
      expect(await found("tr900")).toEqual([ids[4]]);
      expect(await found("REF900009")).toEqual([]);
    }));

  it("matches exactly the text the unguarded search predicate matched", () =>
    withFactoryWorld(async (w) => {
      const dialect = new PgDialect();
      for (const search of SEARCHES) {
        const current = dialect.sqlToQuery(sql`
          SELECT array_agg(n ORDER BY n) AS rows FROM unnest(${sql.param(STORED)}::text[]) WITH ORDINALITY s(v, n)
           WHERE ${separatorInsensitiveTextMatch(search)(sql`v`)}`);
        const [now] = await w.q(current.sql, current.params);
        const [old] = await w.q(
          `SELECT array_agg(n ORDER BY n) AS rows FROM unnest($1::text[]) WITH ORDINALITY s(v, n)
            WHERE v ILIKE $2 OR regexp_replace(lower(coalesce(v::text, '')), '[^[:alnum:]]+', '', 'g') LIKE $3`,
          [STORED, `%${search}%`, `%${normalizeSearchText(search)}%`]
        );
        expect({ search, rows: now.rows }).toEqual({ search, rows: old.rows });
      }
    }));
});
