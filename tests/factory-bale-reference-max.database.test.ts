/**
 * The bale-reference guard reads one row from idx_factory_bales_company_ref_numeric
 * instead of a MAX over every bale. It must return exactly what the MAX did.
 */
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { factoryBaleReferenceMaxSql } from "../server/lib/factoryBaleReferenceMax";
import { manifestEntry } from "./helpers/schemaManifest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const dialect = new PgDialect();

function legacyMax(companyId: number, fallback: number) {
  return {
    text: `SELECT COALESCE(MAX(CAST(REGEXP_REPLACE(reference_number, '[^0-9]', '', 'g') AS BIGINT)), $2)::text AS m
             FROM factory_bales WHERE company_id = $1 AND reference_number ~ '^REF[0-9]+'`,
    params: [companyId, fallback],
  };
}

async function both(
  q: (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>,
  companyId: number,
  fallback: number
) {
  const legacy = legacyMax(companyId, fallback);
  const [old] = await q(legacy.text, legacy.params);
  const current = dialect.sqlToQuery(sql`SELECT (${factoryBaleReferenceMaxSql(companyId, fallback)})::text AS m`);
  const [now] = await q(current.sql, current.params);
  return { old: old?.m, now: now?.m };
}

describe("factory bale reference max", () => {
  it("is backed by the partial expression index in the schema manifest", () => {
    expect(manifestEntry("index", "public.idx_factory_bales_company_ref_numeric")).toBeTruthy();
  });

  it("matches the full MAX for leading zeros, suffixes, other prefixes and the empty fallback", () =>
    withFactoryWorld(async (w) => {
      expect(await both(w.q, w.companyId, 100875)).toEqual({ old: "100875", now: "100875" });
      for (const ref of ["REF0", "REF000000099", "REF10-2", "REF98A7", "REFX1", "XREF999999", "ref777777", "REF0009"]) {
        await w.q(`INSERT INTO factory_bales (company_id, reference_number) VALUES ($1, $2)`, [w.companyId, `${ref}`]);
      }
      expect(await both(w.q, w.companyId, 0)).toEqual({ old: "987", now: "987" });
      await w.q(`INSERT INTO factory_bales (company_id, reference_number) VALUES ($1, 'REF300001')`, [w.companyId]);
      expect(await both(w.q, w.companyId, 0)).toEqual({ old: "300001", now: "300001" });
    }));
});
