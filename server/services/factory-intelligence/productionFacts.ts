/** Produced bales of a period, added up once in PostgreSQL for every breakdown a report shows. */
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { BALE_DAY, BALE_ELIGIBLE, UNASSIGNED, baleCte } from "./baleSql";
import { type Amount, dec, known, ZERO, spoken } from "./decimal";
import { type ReportContext, warn, once } from "./reportContext";

export const PRODUCTION_DIMENSIONS = [
  "total",
  "day",
  "hour",
  "item",
  "category",
  "grade",
  "batch",
  "worker",
  "department",
  "machine",
  "destination",
] as const;
export type ProductionDimension = (typeof PRODUCTION_DIMENSIONS)[number];

export interface ProductionFact {
  key: string;
  label: string;
  category: string | null;
  bales: number;
  kg: Decimal;
  /** Value of the priced bales; null when none of them has a price. */
  value: Amount;
  unpricedBales: number;
  unpricedKg: Decimal;
  /** Recorded material cost of the bales; null when none carries one. */
  baleCost: Amount;
  uncostedBales: number;
  unversionedPrices: number;
}

export type ProductionFacts = Record<ProductionDimension, ProductionFact[]>;

type FactRow = {
  dimension: ProductionDimension;
  key: string | null;
  label: string | null;
  category: string | null;
  bales: string;
  kg: string;
  value: string | null;
  unpriced_bales: string;
  unpriced_kg: string;
  bale_cost: string | null;
  uncosted_bales: string;
  unversioned: string;
};

export const EMPTY_FACT: ProductionFact = {
  key: "",
  label: "",
  category: null,
  bales: 0,
  kg: ZERO,
  value: null,
  unpricedBales: 0,
  unpricedKg: ZERO,
  baleCost: null,
  uncostedBales: 0,
  unversionedPrices: 0,
};

function toFact(row: FactRow): ProductionFact {
  return {
    key: row.key ?? UNASSIGNED,
    label: row.label ?? row.key ?? UNASSIGNED,
    category: row.category,
    bales: Number(row.bales),
    kg: dec(row.kg),
    value: known(row.value),
    unpricedBales: Number(row.unpriced_bales),
    unpricedKg: dec(row.unpriced_kg),
    baleCost: known(row.bale_cost),
    uncostedBales: Number(row.uncosted_bales),
    unversionedPrices: Number(row.unversioned),
  };
}

export const loadProductionFacts = (context: ReportContext): Promise<ProductionFacts> =>
  once(context, "ProductionFacts", readProductionFacts);

async function readProductionFacts(context: ReportContext): Promise<ProductionFacts> {
  const result = await db.execute(sql`
    WITH ${baleCte(context)}
    SELECT CASE GROUPING(day, hour, item, category, grade, mix_batch_id, finalized_by, department, machine_key, destination)
             WHEN 1023 THEN 'total' WHEN 511 THEN 'day' WHEN 767 THEN 'hour' WHEN 895 THEN 'item' WHEN 959 THEN 'category'
             WHEN 991 THEN 'grade' WHEN 1007 THEN 'batch' WHEN 1015 THEN 'worker' WHEN 1019 THEN 'department'
             WHEN 1021 THEN 'machine' WHEN 1022 THEN 'destination' END AS dimension,
           COALESCE(day::text, hour::text, item, category, grade, mix_batch_id::text, finalized_by::text, department,
                    machine_key, destination) AS key,
           CASE WHEN GROUPING(item) = 0 THEN MAX(item_name)
                WHEN GROUPING(finalized_by) = 0 THEN MAX(worker_name)
                WHEN GROUPING(machine_key) = 0 THEN MAX(machine)
                WHEN GROUPING(mix_batch_id) = 0 THEN
                  (SELECT COALESCE(NULLIF(mb.batch_code, ''), NULLIF(mb.name, ''), 'Batch ' || mb.id)
                     FROM factory_mix_batches mb WHERE mb.id = mix_batch_id AND mb.company_id = ${context.companyId})
           END AS label,
           CASE WHEN GROUPING(item) = 0 THEN MAX(category) END AS category,
           COUNT(*) AS bales, COALESCE(SUM(kg), 0) AS kg, SUM(price) AS value,
           COUNT(*) FILTER (WHERE price IS NULL) AS unpriced_bales,
           COALESCE(SUM(kg) FILTER (WHERE price IS NULL), 0) AS unpriced_kg,
           SUM(cost) AS bale_cost, COUNT(*) FILTER (WHERE cost IS NULL) AS uncosted_bales,
           COUNT(*) FILTER (WHERE unversioned) AS unversioned
      FROM bale
     GROUP BY GROUPING SETS ((), (day), (hour), (item), (category), (grade), (mix_batch_id), (finalized_by),
                             (department), (machine_key), (destination))
  `);
  const facts = Object.fromEntries(
    PRODUCTION_DIMENSIONS.map((name): [ProductionDimension, ProductionFact[]] => [name, []])
  ) as ProductionFacts;
  for (const row of resultRows<FactRow>(result)) facts[row.dimension].push(toFact(row));
  for (const name of ["day", "hour"] as const)
    facts[name].sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));
  for (const name of PRODUCTION_DIMENSIONS)
    if (name !== "day" && name !== "hour") facts[name].sort((a, b) => b.kg.comparedTo(a.kg));
  noteMissing(context, facts.total[0]);
  return facts;
}

function noteMissing(context: ReportContext, total: ProductionFact | undefined) {
  if (!total) return;
  if (total.unpricedBales > 0)
    warn(
      context,
      "missing_prices",
      `${spoken(total.unpricedBales)} bales (${spoken(total.unpricedKg, 2)} KG) have no price on the chosen basis. They are not in the value, so value and profit are understated.`
    );
  if (total.unversionedPrices > 0)
    warn(
      context,
      "price_history_missing",
      `${total.unversionedPrices} bales were made before price history was recorded; they use the current price.`,
      "info"
    );
}

/** KG of each day with production: enough for a trend, without the breakdowns. */
export async function loadDailyKg(
  companyId: number,
  from: string,
  to: string
): Promise<{ day: string; kg: Decimal }[]> {
  const rows = resultRows<{ day: string; kg: string }>(
    await db.execute(sql`
      SELECT ${BALE_DAY}::text AS day, SUM(b.weight_kg) AS kg FROM factory_bales b
       WHERE b.company_id = ${companyId} AND ${BALE_ELIGIBLE} AND ${BALE_DAY} BETWEEN ${from}::date AND ${to}::date
       GROUP BY 1 HAVING SUM(b.weight_kg) > 0 ORDER BY 1`)
  );
  return rows.map((row) => ({ day: row.day, kg: dec(row.kg) }));
}

export function totalFact(facts: ProductionFacts): ProductionFact {
  return facts.total[0] ?? EMPTY_FACT;
}
