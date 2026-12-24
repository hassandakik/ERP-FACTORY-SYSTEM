/** Stock Aging: finished bales by days since they were first produced. */
import { sql } from "drizzle-orm";
import type { IntelligenceReport, ReportKpi, ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { firstRow, resultRows } from "../../lib/queryResult";
import { sqlArray } from "../../lib/sqlArray";
import { dec, known, percentOf, ZERO, spoken } from "./decimal";
import { agingHeadline } from "./headlines";
import { cell, col, kpi, rankChart, report } from "./reportBuilder";
import { type ReportContext, warn } from "./reportContext";
import { stockCte, undatedExits } from "./stockSql";

export const UNKNOWN_BUCKET = "Unknown";

/** "0–7", "8–15", … ">365" from the configured upper bounds. */
export function bucketLabels(ends: readonly number[]): string[] {
  return [...ends.map((end, index) => `${index === 0 ? 0 : ends[index - 1] + 1}–${end}`), `>${ends[ends.length - 1]}`];
}

/** Zero-based bucket of a bale, NULL when its production date is not recorded. */
export function bucketSql(context: ReportContext) {
  const ends = sqlArray(context.config.aging.bucketEnds);
  return sql`width_bucket((${context.to}::date - made_on) - 1, ${ends})`;
}

type Row = Record<"key" | "label" | "category" | "kg" | "cost" | "value" | "age" | "oldest", string | null> & {
  dimension: "total" | "bucket" | "item" | "category" | "grade" | "location";
  bales: string;
  uncosted: string;
  unpriced: string;
  over30: string;
  over60: string;
  over90: string;
  over180: string;
};

function stockRow(context: ReportContext, row: Row, total: Row, labels: string[]): ReportRow {
  const bucket = row.dimension === "bucket" ? (row.key === null ? UNKNOWN_BUCKET : labels[Number(row.key)]) : null;
  return {
    key: bucket ?? row.key,
    label: bucket ?? row.label ?? row.key,
    category: row.category,
    bales: Number(row.bales),
    kg: cell(known(row.kg), "kg"),
    share: cell(percentOf(dec(row.kg), dec(total.kg)), "percent"),
    age: cell(known(row.age), "days"),
    oldest: cell(known(row.oldest), "days"),
    over90: Number(row.over90),
    over180: Number(row.over180),
    ...(context.costs ? { cost: cell(known(row.cost), "money") } : {}),
    ...(context.selling ? { value: cell(known(row.value), "money") } : {}),
  };
}

function stockTable(context: ReportContext, id: string, title: string, first: string, rows: ReportRow[]): ReportTable {
  return {
    id,
    title,
    columns: [
      col("label", first),
      ...(id === "item" ? [col("key", "Article code"), col("category", "Category")] : []),
      col("bales", "Bales", "bales"),
      col("kg", "KG", "kg"),
      col("share", "% of KG", "percent"),
      ...(context.costs ? [col("cost", "Cost value", "money")] : []),
      ...(context.selling ? [col("value", "Selling value", "money")] : []),
      col("age", "Average age", "days"),
      col("oldest", "Oldest", "days"),
      col("over90", "Bales over 90 days", "bales"),
      col("over180", "Bales over 180 days", "bales"),
    ],
    rows,
    detail: { [id]: "key" },
  };
}

export interface AgingTotals {
  bales: number;
  kg: string | null;
  over90: number;
}

export async function loadAging(context: ReportContext) {
  const age = sql`(${context.to}::date - made_on)`;
  const rows = resultRows<Row>(
    await db.execute(sql`
      WITH ${stockCte(context)}, aged AS (SELECT stock.*, ${bucketSql(context)} AS bucket, ${age} AS age FROM stock)
      SELECT CASE GROUPING(bucket, item, category, grade, location) WHEN 31 THEN 'total' WHEN 15 THEN 'bucket' WHEN 23 THEN 'item'
                  WHEN 27 THEN 'category' WHEN 29 THEN 'grade' ELSE 'location' END AS dimension,
             COALESCE(bucket::text, item, category, grade, location) AS key,
             CASE WHEN GROUPING(item) = 0 THEN MAX(item_name) END AS label,
             CASE WHEN GROUPING(item) = 0 THEN MAX(category) END AS category,
             COUNT(*) AS bales, SUM(kg) AS kg, SUM(cost) AS cost, SUM(price) AS value, AVG(age) AS age, MAX(age) AS oldest,
             COUNT(*) FILTER (WHERE cost IS NULL) AS uncosted, COUNT(*) FILTER (WHERE price IS NULL) AS unpriced,
             COUNT(*) FILTER (WHERE age > 30) AS over30, COUNT(*) FILTER (WHERE age > 60) AS over60,
             COUNT(*) FILTER (WHERE age > 90) AS over90, COUNT(*) FILTER (WHERE age > 180) AS over180
        FROM aged GROUP BY GROUPING SETS ((), (bucket), (item), (category), (grade), (location))
       ORDER BY SUM(kg) DESC NULLS LAST`)
  );
  return { rows, total: rows.find((row) => row.dimension === "total") as Row };
}

async function agingWarnings(context: ReportContext, total: Row, unknown: Row | undefined): Promise<void> {
  if (unknown)
    warn(
      context,
      "production_date_missing",
      `${spoken(Number(unknown.bales))} bales have no recorded production date and are listed as Unknown.`
    );
  if (context.costs && Number(total.uncosted) > 0)
    warn(
      context,
      "stock_cost_missing",
      `${spoken(Number(total.uncosted))} bales have no recorded cost, so the cost value is understated.`
    );
  if (context.selling && Number(total.unpriced) > 0)
    warn(context, "stock_price_missing", `${total.unpriced} bales have no price, so the selling value is understated.`);
  if (context.to < context.today) {
    const undated = Number(firstRow<{ count: number }>(await db.execute(undatedExits(context)))?.count ?? 0);
    warn(
      context,
      "historical_stock",
      undated > 0
        ? `Past stock is rebuilt from dated sales and removals. ${undated} bales left with no recorded date and are not included.`
        : `Past stock is rebuilt from dated sales and removals; locations and prices are today's.`,
      undated > 0 ? "warning" : "info"
    );
  }
}

function agingKpis(context: ReportContext, total: Row): ReportKpi[] {
  const over = (days: 30 | 60 | 90 | 180) =>
    kpi(`over${days}`, `Older than ${days} days`, dec(total[`over${days}`]), {
      kind: "bales",
      source: "recorded",
      note: `Bales produced more than ${days} days before the report date.`,
      table: "bucket",
      ...(days >= 90 && Number(total[`over${days}`]) > 0 ? { tone: "warn" as const } : {}),
    });
  return [
    kpi("bales", "Bales in stock", dec(total.bales), {
      kind: "bales",
      source: "recorded",
      note: "Includes bales reserved for open orders.",
      table: "item",
    }),
    kpi("kg", "KG in stock", known(total.kg) ?? ZERO, {
      kind: "kg",
      source: "recorded",
      note: "Recorded bale weights.",
      table: "item",
    }),
    ...(context.costs
      ? [
          kpi("cost", "Cost value", known(total.cost), {
            kind: "money",
            source: "recorded",
            note: "Recorded bale cost.",
            table: "item",
          }),
        ]
      : []),
    ...(context.selling
      ? [
          kpi("value", "Selling value", known(total.value), {
            kind: "money",
            source: "estimated",
            note: "Bales × current catalogue price.",
            table: "item",
          }),
        ]
      : []),
    kpi("age", "Average age", known(total.age), {
      kind: "days",
      source: "recorded",
      note: "Average days since production, per bale.",
    }),
    kpi("oldest", "Oldest bale", known(total.oldest), {
      kind: "days",
      source: "recorded",
      note: "Days since the oldest bale was produced.",
    }),
    over(30),
    over(60),
    over(90),
    over(180),
  ];
}

export async function agingReport(context: ReportContext): Promise<IntelligenceReport> {
  const { rows, total } = await loadAging(context);
  const labels = bucketLabels(context.config.aging.bucketEnds);
  const unknown = rows.find((row) => row.dimension === "bucket" && row.key === null);
  await agingWarnings(context, total, unknown);
  const of = (dimension: Row["dimension"]) =>
    rows.filter((row) => row.dimension === dimension).map((row) => stockRow(context, row, total, labels));
  const buckets = [...labels, ...(unknown ? [UNKNOWN_BUCKET] : [])].map(
    (label) => of("bucket").find((row) => row.key === label) ?? { key: label, label, bales: 0, kg: 0, share: 0 }
  );
  return report(context, "stock-aging", {
    headline: agingHeadline(total),
    kpis: agingKpis(context, total),
    charts: [
      {
        id: "bucket",
        title: "KG by age in days",
        type: "bar",
        kind: "kg",
        labelKey: "label",
        series: [{ key: "kg", label: "KG" }],
        rows: buckets,
      },
      rankChart("old", "Items with the most bales over 90 days", "bales", "over90", of("item")),
    ],
    tables: [
      stockTable(context, "bucket", "By age", "Age in days", buckets),
      stockTable(context, "item", "By item", "Item", of("item")),
      stockTable(context, "category", "By category", "Category", of("category")),
      stockTable(context, "grade", "By grade", "Grade", of("grade")),
      stockTable(context, "location", "By location", "Location", of("location")),
    ],
  });
}
