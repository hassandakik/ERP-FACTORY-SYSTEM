/**
 * Factory production is a physical-bale projection, not a stock balance or a
 * Daybook snapshot. Sold/dispatched bales remain historical production;
 * deleted/removed/repacked originals and unfinished pressing do not.
 * Historical imports without stock_entry_date retain the Overview's creation-date fallback.
 */
export const PRODUCTION_EXCLUDED_STATUSES = ["DELETED", "REMOVED", "REPACKED", "PENDING_PRESSING"] as const;

type BaleAlias = "b" | "fb";

export function productionBaleDateSql(alias: BaleAlias): string {
  return `COALESCE(${alias}.stock_entry_date, ${alias}.created_at::date)`;
}

export function productionBaleEligibleSql(alias: BaleAlias): string {
  const excluded = PRODUCTION_EXCLUDED_STATUSES.map((status) => `'${status}'`).join(", ");
  return `${alias}.status NOT IN (${excluded}) AND ${alias}.deleted_at IS NULL`;
}
