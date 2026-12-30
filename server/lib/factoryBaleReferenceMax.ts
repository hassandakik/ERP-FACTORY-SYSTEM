import { sql, type SQL } from "drizzle-orm";

/** The digits of a reference with leading zeros removed: longer is larger, then compare as text. */
const SIGNIFICANT_DIGITS = sql`ltrim(regexp_replace(reference_number, '[^0-9]', '', 'g'), '0')`;

/**
 * Labels printed on a PC offline have nine digits, from that PC's own range
 * (scripts/pc-sync/local/baleNumbers.mjs); the company's own numbers never follow them.
 */
export const notPrintedOffline = sql`reference_number !~ '^REF[1-9][0-9]{8}$'`;
const REF_REFERENCES = sql`reference_number ~ '^REF[0-9]+' AND ${notPrintedOffline}`;
/** Exactly the predicate of `idx_factory_bales_company_other_ref_numeric`. */
const OTHER_NUMBERED_REFERENCES = sql`reference_number !~ '^REF[0-9]+' AND reference_number ~ '[0-9]'`;

/**
 * The largest number among one group of the company's references, or NULL. The
 * row with the most significant digits holds the maximum, so one index entry
 * answers it, and the cast fails in exactly the cases a MAX over all would.
 */
function largestReference(companyId: number, group: SQL): SQL {
  return sql`(
    SELECT CAST(REGEXP_REPLACE(reference_number, '[^0-9]', '', 'g') AS BIGINT)
      FROM factory_bales
     WHERE company_id = ${companyId} AND ${group}
     ORDER BY length(${SIGNIFICANT_DIGITS}) DESC, ${SIGNIFICANT_DIGITS} COLLATE "C" DESC
     LIMIT 1
  )`;
}

/**
 * The largest number among the company's own `REF…` bale references, or `fallback`
 * when it has none. Same value as
 * `COALESCE(MAX(CAST(REGEXP_REPLACE(reference_number, '[^0-9]', '', 'g') AS BIGINT)), fallback)`
 * over `reference_number ~ '^REF[0-9]+'` (without the labels printed offline), read as a single row from
 * `idx_factory_bales_company_ref_numeric` instead of scanning every bale.
 */
export function factoryBaleReferenceMaxSql(companyId: number, fallback: number): SQL<number> {
  return sql<number>`COALESCE(${largestReference(companyId, REF_REFERENCES)}, ${fallback})`;
}

/**
 * The same over every reference that has a digit, whatever its prefix: the
 * larger of the `REF…` lookup and the one for all other references.
 */
export function anyBaleReferenceMaxSql(companyId: number, fallback: number): SQL<number> {
  return sql<number>`COALESCE(GREATEST(
    ${largestReference(companyId, REF_REFERENCES)},
    ${largestReference(companyId, OTHER_NUMBERED_REFERENCES)}
  ), ${fallback})`;
}
