/** Dead Stock Detection: items in stock with weak outside demand. */
import { eq, sql } from "drizzle-orm";
import { factoryIntelligenceStockReviews } from "@shared/schema";
import { classifyStock, type StockClass, type StockVerdict } from "@shared/factoryIntelligence/deadStock";
import { daysBetween } from "@shared/factoryIntelligence/calendar";
import type {
  IntelligenceReport,
  ReportColumn,
  ReportKpi,
  ReportRow,
  ReportTable,
} from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { BALE_DAY, BALE_ELIGIBLE, NO_CODE } from "./baleSql";
import { dec, known, sumKnown, ZERO } from "./decimal";
import { deadStockHeadline } from "./headlines";
import { cell, col, kpi, rankChart, report } from "./reportBuilder";
import { type ReportContext, warn } from "./reportContext";
import { stockCte } from "./stockSql";

type Row = Record<
  | "item"
  | "name"
  | "category"
  | "kg"
  | "cost"
  | "value"
  | "last_made"
  | "last_sale"
  | "last_pos"
  | "last_order"
  | "oldest"
  | "first_made"
  | "destinations",
  string | null
> & { bales: string; sold: string; sold_before: string; produced: string };

export interface StockItem {
  row: Row;
  verdict: StockVerdict;
  daysWithoutDemand: number | null;
  monthlyDemand: number;
}

export async function loadStockItems(context: ReportContext): Promise<StockItem[]> {
  const { companyId, to, config } = context;
  const { demandDays } = config.deadStock;
  const [result, reviews] = await Promise.all([
    db.execute(sql`
      WITH ${stockCte(context)},
      held AS (
        SELECT item, MAX(item_name) AS name, MAX(category) AS category, COUNT(*) AS bales, SUM(kg) AS kg, SUM(cost) AS cost,
               SUM(price) AS value, MIN(made_on) AS oldest FROM stock GROUP BY item
      ),
      made AS (
        SELECT COALESCE(NULLIF(b.article_code, ''), ${NO_CODE}) AS item, MAX(${BALE_DAY}) AS last_made,
               MIN(${BALE_DAY}) AS first_made,
               COUNT(*) FILTER (WHERE ${BALE_DAY} > ${to}::date - ${demandDays}::int) AS produced
          FROM factory_bales b
         WHERE b.company_id = ${companyId} AND ${BALE_ELIGIBLE}
           AND ${BALE_DAY} <= ${to}::date GROUP BY 1
      ),
      sale AS (
        SELECT COALESCE(NULLIF(b.article_code, ''), ${NO_CODE}) AS item, MAX(e.day) AS last_sale,
               MAX(e.day) FILTER (WHERE e.link IS NULL) AS last_pos, MAX(e.day) FILTER (WHERE e.link IS NOT NULL) AS last_order,
               COUNT(*) FILTER (WHERE e.day > ${to}::date - ${demandDays}::int) AS sold,
               COUNT(*) FILTER (WHERE e.day > ${to}::date - ${demandDays * 2}::int AND e.day <= ${to}::date - ${demandDays}::int) AS sold_before,
               string_agg(DISTINCT NULLIF(BTRIM(e.destination), ''), ', ') AS destinations
          FROM last_exit e JOIN factory_bales b ON b.id = e.bale_id AND b.company_id = ${companyId}
         WHERE e.kind = 'sale' AND e.day <= ${to}::date GROUP BY 1
      )
      SELECT held.*, made.last_made::text, made.first_made::text, held.oldest::text AS oldest, sale.last_sale::text, sale.last_pos::text,
             sale.last_order::text, sale.destinations, COALESCE(made.produced, 0) AS produced, COALESCE(sale.sold, 0) AS sold,
             COALESCE(sale.sold_before, 0) AS sold_before
        FROM held LEFT JOIN made USING (item) LEFT JOIN sale USING (item)
       ORDER BY held.kg DESC`),
    db.select().from(factoryIntelligenceStockReviews).where(eq(factoryIntelligenceStockReviews.companyId, companyId)),
  ]);
  const confirmed = new Set(reviews.filter((review) => review.confirmed).map((review) => review.articleCode));
  const since = (day: string | null) => (day === null ? null : daysBetween(day, to));
  return resultRows<Row>(result).map((row) => {
    const historyDays = since(row.first_made);
    // A young item is averaged over the days it has existed, not over the whole window.
    const window = Math.min(demandDays, Math.max(historyDays ?? demandDays, 1));
    const monthlyDemand = dec(row.sold).times(30).div(window).toNumber();
    const daysWithoutDemand = since(row.last_sale);
    const verdict = classifyStock(
      {
        bales: Number(row.bales),
        oldestDays: since(row.oldest),
        historyDays,
        daysWithoutDemand,
        sold: Number(row.sold),
        soldBefore: Number(row.sold_before),
        produced: Number(row.produced),
        monthlyDemand,
        confirmed: row.item !== null && confirmed.has(row.item),
      },
      config.deadStock
    );
    return { row, verdict, daysWithoutDemand, monthlyDemand };
  });
}

const CLASSES: StockClass[] = [
  "Potential Dead Stock",
  "Confirmed by Owner",
  "At Risk",
  "Slow Moving",
  "Normal",
  "Fast Moving",
  "Insufficient Data",
];
export const isDead = (item: StockItem) =>
  item.verdict.classification === "Potential Dead Stock" || item.verdict.classification === "Confirmed by Owner";

const moneyCells = (context: ReportContext, rows: Row[]): ReportRow => ({
  ...(context.costs ? { cost: cell(sumKnown(rows.map((row) => known(row.cost))), "money") } : {}),
  ...(context.selling ? { value: cell(sumKnown(rows.map((row) => known(row.value))), "money") } : {}),
});

function deadStockKpis(context: ReportContext, items: StockItem[]): ReportKpi[] {
  const dead = items.filter(isDead);
  const count = (name: StockClass) => dec(items.filter((item) => item.verdict.classification === name).length);
  return [
    kpi("dead_items", "Potential dead stock items", dec(dead.length), {
      kind: "count",
      source: "estimated",
      note: "Includes items an owner confirmed.",
      tone: dead.length > 0 ? "warn" : "good",
      table: "items",
    }),
    kpi("dead_bales", "Bales in those items", dec(dead.reduce((sum, item) => sum + Number(item.row.bales), 0)), {
      kind: "bales",
      source: "recorded",
      note: "Bales still in stock.",
      table: "items",
    }),
    kpi("dead_kg", "KG in those items", sumKnown(dead.map((item) => known(item.row.kg))) ?? ZERO, {
      kind: "kg",
      source: "recorded",
      note: "Recorded bale weights.",
      table: "items",
    }),
    ...(context.costs
      ? [
          kpi("dead_cost", "Cost tied up", sumKnown(dead.map((item) => known(item.row.cost))), {
            kind: "money",
            source: "recorded",
            note: "Recorded cost of those bales.",
            table: "items",
          }),
        ]
      : []),
    kpi("at_risk", "At-risk items", count("At Risk"), {
      kind: "count",
      source: "estimated",
      note: "Too much stock for the demand, or falling sales.",
      table: "class",
    }),
    kpi("slow", "Slow-moving items", count("Slow Moving"), {
      kind: "count",
      source: "estimated",
      note: "Demand exists, but stock covers a long period.",
      table: "class",
    }),
    kpi("fast", "Fast-moving items", count("Fast Moving"), {
      kind: "count",
      source: "estimated",
      note: "Stock covers a short period of demand.",
      table: "class",
    }),
  ];
}

function itemsTable(context: ReportContext, items: StockItem[], moneyColumns: ReportColumn[]): ReportTable {
  const { demandDays } = context.config.deadStock;
  return {
    id: "items",
    title: "Items in stock",
    note: `Demand is finalized orders and factory POS sales of the last ${demandDays} days. Transfers between locations and scans are not demand.`,
    columns: [
      col("key", "Article code"),
      col("label", "Item"),
      col("category", "Category"),
      col("classification", "Classification"),
      col("bales", "Bales", "bales"),
      col("kg", "KG", "kg"),
      ...moneyColumns,
      col("last_made", "Last production", "date"),
      col("last_sale", "Last sale", "date"),
      col("last_order", "Last dispatch", "date", { optional: true }),
      col("idle", "Days without demand", "days"),
      col("monthly", "Average monthly demand (bales)", "kg"),
      col("coverage", "Months of coverage", "kg"),
      col("sell_through", "Sell-through %", "percent"),
      col("reason", "Reason"),
      col("action", "Suggested action"),
      col("destinations", "Destinations sold to", "text", { optional: true }),
    ],
    rows: items.map(({ row, verdict, daysWithoutDemand, monthlyDemand }) => ({
      key: row.item,
      label: row.name,
      category: row.category,
      classification: verdict.classification,
      bales: Number(row.bales),
      kg: cell(known(row.kg), "kg"),
      ...moneyCells(context, [row]),
      last_made: row.last_made,
      last_sale: row.last_sale,
      last_order: row.last_order,
      idle: daysWithoutDemand,
      monthly: cell(monthlyDemand, "money"),
      coverage: verdict.coverageMonths === null ? null : cell(verdict.coverageMonths, "money"),
      sell_through: verdict.sellThroughPercent === null ? null : cell(verdict.sellThroughPercent, "percent"),
      reason: verdict.reasons.join("; ") || "None of the warning rules apply",
      action: verdict.action,
      destinations: row.destinations,
    })),
    detail: { item: "key" },
  };
}

export async function deadStockReport(context: ReportContext): Promise<IntelligenceReport> {
  const items = await loadStockItems(context);
  if (context.to < context.today)
    warn(
      context,
      "historical_stock",
      `Past stock is rebuilt from dated sales and removals; prices are today's.`,
      "info"
    );
  const money = {
    ...(context.costs ? { cost: "Stock cost" } : {}),
    ...(context.selling ? { value: "Selling value" } : {}),
  };
  const moneyColumns = Object.entries(money).map(([id, label]) => col(id, label, "money"));
  const totals = (list: StockItem[]) => ({
    items: list.length,
    bales: list.reduce((sum, item) => sum + Number(item.row.bales), 0),
    kg: cell(
      list.reduce((sum, item) => sum.plus(dec(item.row.kg)), ZERO),
      "kg"
    ),
    ...moneyCells(
      context,
      list.map((item) => item.row)
    ),
  });
  const classes = CLASSES.map((name) => ({
    key: name,
    label: name,
    ...totals(items.filter((item) => item.verdict.classification === name)),
  }));
  const classTable: ReportTable = {
    id: "class",
    title: "By classification",
    columns: [
      col("label", "Classification"),
      col("items", "Items", "count"),
      col("bales", "Bales", "bales"),
      col("kg", "KG", "kg"),
      ...moneyColumns,
    ],
    rows: classes,
  };
  const dead = items.filter(isDead);
  return report(context, "dead-stock", {
    headline: deadStockHeadline(
      {
        items: dead.length,
        bales: dead.reduce((sum, item) => sum + Number(item.row.bales), 0),
        atRisk: items.filter((item) => item.verdict.classification === "At Risk").length,
      },
      context.config.deadStock.demandDays
    ),
    kpis: deadStockKpis(context, items),
    charts: [
      {
        id: "class",
        title: "KG by classification",
        type: "bar",
        kind: "kg",
        labelKey: "label",
        series: [{ key: "kg", label: "KG" }],
        rows: classes,
      },
      rankChart(
        "dead",
        "Largest dead stock items",
        "bales",
        "bales",
        dead.map(({ row }) => ({ key: row.item, label: row.name, bales: Number(row.bales) }))
      ),
    ],
    tables: [itemsTable(context, items, moneyColumns), classTable],
  });
}
