/**
 * The one definition of "a produced bale and its price" behind every intelligence report. Dates and
 * eligibility come from the Production Overview (productionBaleScope), so totals agree with it.
 */
import { sql, type SQL } from "drizzle-orm";
import { productionBaleDateSql, productionBaleEligibleSql } from "../factory/productionBaleScope";
import type { ReportContext } from "./reportContext";

export interface BaleFilters {
  day?: string;
  item?: string;
  category?: string;
  grade?: string;
  batch?: string;
  worker?: string;
  department?: string;
  machine?: string;
  destination?: string;
  hour?: string;
}

/** The day a bale counts as produced, and whether it counts at all: the rules every production report uses. */
export const BALE_DAY = sql.raw(productionBaleDateSql("b"));
export const BALE_ELIGIBLE = sql.raw(productionBaleEligibleSql("b"));
export const NO_CODE = "(no code)";
export const UNASSIGNED = "(not recorded)";

/** The Overview keeps wipers, garbage and rags out of production value. */
export const WIPER_PATTERN = "(wiper|garbage|(^|[^a-z])rags?([^a-z]|$))";

type PriceContext = Pick<ReportContext, "companyId" | "config" | "from" | "to">;

/** Average price actually charged for the article: orders invoiced in the period. */
function orderPrices({ companyId, from, to }: PriceContext): SQL {
  return sql`
    SELECT COALESCE(NULLIF(cob.article_code, ''), b.article_code) AS article_code, AVG(cob.price_used) AS price
      FROM customer_order_bales cob
      JOIN customer_orders co ON co.id = cob.order_id AND co.company_id = ${companyId} AND co.deleted_at IS NULL
       AND co.status IN ('FINALIZED', 'DISPATCHED', 'SOLD', 'INVOICED', 'COMPLETED')
      LEFT JOIN factory_bales b ON b.id = cob.bale_id AND b.company_id = ${companyId}
     WHERE cob.price_used > 0
       AND COALESCE(co.finalized_at::date, co.order_date) BETWEEN ${from}::date AND ${to}::date
     GROUP BY 1`;
}

function destinationPrices({ companyId, config }: PriceContext): SQL {
  return sql`
    SELECT article_code, AVG(price_per_bale) AS price
      FROM customer_destination_price_lists
     WHERE company_id = ${companyId} AND price_per_bale > 0
       AND UPPER(BTRIM(destination)) = UPPER(BTRIM(${config.pricing.destination ?? ""}))
     GROUP BY article_code`;
}

function cataloguePrices({ companyId, config }: PriceContext): SQL {
  const column = sql.raw(config.pricing.basis === "selling" ? "selling_price" : "production_price");
  return sql`
    SELECT DISTINCT ON (article_code) article_code, ${column} AS price
      FROM factory_bale_products WHERE company_id = ${companyId}
     ORDER BY article_code, id DESC`;
}

/** Catalogue price recorded by the end of the production day, from the append-only product history. */
function historicalPrice(context: PriceContext): SQL {
  if (context.config.pricing.timing !== "historical") return sql`NULL::numeric`;
  const column = context.config.pricing.basis === "selling" ? "selling_price" : "production_price";
  return sql`(SELECT NULLIF(h.new_values ->> ${column}::text, '')::numeric FROM factory_row_history h
    WHERE h.company_id = ${context.companyId} AND h.table_name = 'factory_bale_products' AND h.record_id = b.product_id
      AND h.new_values ? ${column}::text AND h.recorded_at < ${BALE_DAY} + 1
    ORDER BY h.recorded_at DESC, h.id DESC LIMIT 1)`;
}

/** Leaves out the bales of the last day that were recorded after the minute a comparison is made for. */
function withinCutoff({ cutoffMinute, to, timezone }: ReportContext): SQL {
  if (cutoffMinute === undefined) return sql``;
  const recorded = sql`(COALESCE(b.finalized_at, b.pressed_at) AT TIME ZONE 'UTC' AT TIME ZONE ${timezone})`;
  return sql`AND (${BALE_DAY} < ${to}::date OR ${recorded} IS NULL
         OR ${recorded} <= ${to}::date + make_interval(mins => ${cutoffMinute}::int))`;
}

/**
 * CTEs ending in `bale`: one row per produced bale of the period, with a NULL price when none is
 * recorded. `price_missing` never includes the wiper bales the value deliberately leaves out.
 */
export function baleCte(context: ReportContext, filters: BaleFilters = {}): SQL {
  const { companyId, config, from, to, timezone } = context;
  const { basis, includeWiperValue, timing } = config.pricing;
  const catalogue = basis === "production" || basis === "selling";
  const prices =
    basis === "orders"
      ? orderPrices(context)
      : basis === "destination"
        ? destinationPrices(context)
        : cataloguePrices(context);
  const ownPrice = catalogue ? sql.raw(`p.${basis === "selling" ? "selling_price" : "production_price"}`) : sql`NULL`;
  const recorded = catalogue ? historicalPrice(context) : sql`NULL::numeric`;
  return sql`
  price_list AS MATERIALIZED (${prices}),
  raw_bale AS MATERIALIZED (
    SELECT b.id, ${BALE_DAY} AS day, b.reference_number, b.mix_batch_id, b.finalized_by, b.erp_location_id, b.status,
           COALESCE(NULLIF(b.article_code, ''), ${NO_CODE}) AS item,
           COALESCE(NULLIF(p.name, ''), NULLIF(b.product_name, ''), NULLIF(b.article_code, ''), ${NO_CODE}) AS item_name,
           COALESCE(NULLIF(cat.name, ''), NULLIF(b.category, ''), ${UNASSIGNED}) AS category,
           COALESCE(NULLIF(b.grade, ''), ${UNASSIGNED}) AS grade,
           COALESCE(b.weight_kg, 0)::numeric AS kg, NULLIF(b.total_cost, 0) AS cost,
           COALESCE(b.finalized_at, b.pressed_at) AT TIME ZONE 'UTC' AT TIME ZONE ${timezone} AS made_at,
           ${recorded} AS price_then,
           COALESCE(NULLIF(${ownPrice}, 0), NULLIF(pl.price, 0))::numeric AS price_now
      FROM factory_bales b
      LEFT JOIN factory_bale_products p ON p.id = b.product_id AND p.company_id = ${companyId}
      LEFT JOIN factory_categories cat ON cat.id = p.category_id AND cat.company_id = ${companyId}
      LEFT JOIN price_list pl ON pl.article_code = b.article_code
     WHERE b.company_id = ${companyId} AND ${BALE_ELIGIBLE}
       AND ${BALE_DAY} BETWEEN ${from}::date AND ${to}::date ${withinCutoff(context)}
  ),
  press AS (
    SELECT DISTINCT ON (c.bale_id) c.bale_id, c.machine_id,
           COALESCE(m.name, c.machine_name_snapshot, 'Machine ' || c.machine_id) AS machine
      FROM factory_pressing_confirmations c
      LEFT JOIN factory_pressing_machines m ON m.id = c.machine_id AND m.company_id = ${companyId}
     WHERE c.company_id = ${companyId} AND c.voided_at IS NULL AND c.bale_id IN (SELECT id FROM raw_bale)
     ORDER BY c.bale_id, c.confirmed_at DESC, c.id DESC
  ),
  sent AS (
    SELECT DISTINCT ON (cob.bale_id) cob.bale_id, COALESCE(NULLIF(BTRIM(co.destination), ''), 'No destination') AS destination
      FROM customer_order_bales cob
      JOIN customer_orders co ON co.id = cob.order_id AND co.company_id = ${companyId}
       AND co.deleted_at IS NULL AND co.status <> 'CANCELLED'
     WHERE cob.bale_id IN (SELECT id FROM raw_bale)
     ORDER BY cob.bale_id, cob.id DESC
  ),
  described AS (
    SELECT r.*, w.full_name AS worker_name, COALESCE(NULLIF(w.department, ''), ${UNASSIGNED}) AS department,
           COALESCE(press.machine, ${UNASSIGNED}) AS machine, COALESCE(press.machine_id::text, ${UNASSIGNED}) AS machine_key,
           COALESCE(sent.destination, 'Not allocated yet') AS destination,
           CASE WHEN r.made_at::date = r.day THEN EXTRACT(HOUR FROM r.made_at)::int END AS hour,
           (LOWER(r.category) ~ ${WIPER_PATTERN}) AS wiper,
           ${timing === "historical"} AND catalogued.on_catalogue AND r.price_then IS NULL AS unversioned
      FROM raw_bale r
      CROSS JOIN (SELECT ${catalogue}::boolean AS on_catalogue) catalogued
      LEFT JOIN factory_workers w ON w.id = r.finalized_by AND w.company_id = ${companyId}
      LEFT JOIN press ON press.bale_id = r.id
      LEFT JOIN sent ON sent.bale_id = r.id
  ),
  bale AS (
    SELECT d.*, CASE WHEN d.wiper AND NOT ${includeWiperValue} THEN 0 ELSE COALESCE(NULLIF(d.price_then, 0), d.price_now) END AS price
      FROM described d
     WHERE ${baleConditions(filters)}
  )`;
}

function baleConditions(filters: BaleFilters): SQL {
  const parts: SQL[] = [sql`TRUE`];
  const equal = (column: SQL, value: string | undefined) => {
    if (value !== undefined) parts.push(sql`${column} = ${value}`);
  };
  equal(sql`d.day::text`, filters.day);
  equal(sql`d.item`, filters.item);
  equal(sql`d.category`, filters.category);
  equal(sql`d.grade`, filters.grade);
  equal(sql`COALESCE(d.mix_batch_id::text, ${UNASSIGNED})`, filters.batch);
  equal(sql`COALESCE(d.finalized_by::text, ${UNASSIGNED})`, filters.worker);
  equal(sql`d.department`, filters.department);
  equal(sql`d.machine_key`, filters.machine);
  equal(sql`d.destination`, filters.destination);
  equal(sql`d.hour::text`, filters.hour);
  return sql.join(parts, sql` AND `);
}
