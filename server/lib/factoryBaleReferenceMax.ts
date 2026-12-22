import { sql, type SQL } from "drizzle-orm";

/** The digits of a reference with leading zeros removed: longer is larger, then compare as text. */
const SIGNIFICANT_DIGITS = sql`ltrim(regexp_replace(reference_number, '[^0-9]', '', 'g'), '0')`;

/**
 * The largest number among the company's `REF…` bale references, or `fallback`
 * when it has none. Same value as
 * `COALESCE(MAX(CAST(REGEXP_REPLACE(reference_number, '[^0-9]', '', 'g') AS BIGINT)), fallback)`
 * over `reference_number ~ '^REF[0-9]+'`, read as a single row from
 * `idx_factory_bales_company_ref_numeric` instead of scanning every bale.
 * The row with the most significant digits holds the maximum, so the cast
 * fails in exactly the cases the full MAX would.
 */
export function factoryBaleReferenceMaxSql(companyId: number, fallback: number): SQL<number> {
  return sql<number>`COALESCE((
    SELECT CAST(REGEXP_REPLACE(reference_number, '[^0-9]', '', 'g') AS BIGINT)
      FROM factory_bales
     WHERE company_id = ${companyId} AND reference_number ~ '^REF[0-9]+'
     ORDER BY length(${SIGNIFICANT_DIGITS}) DESC, ${SIGNIFICANT_DIGITS} COLLATE "C" DESC
     LIMIT 1
  ), ${fallback})`;
}
