/** Live Factory Profit uses the material inside finished bales. */
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import type { IntelligenceReport, ReportKpi, ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { dec, minus, ratio } from "./decimal";
import { loadProfitModel } from "./profitModel";
import { cell, col, kpi, profitTone, report } from "./reportBuilder";
import { previousContext, type ReportContext } from "./reportContext";
import { materialTable, breakdownTable, supplierFacts } from "./profitTables";

export const TREND_DAYS = 14;
type Totals = Awaited<ReturnType<typeof loadProfitModel>>["totals"];

function figures(totals: Totals) {
  const value = cell(totals.value, "money");
  const material = cell(totals.materialCost, "money");
  const profit = minus(value === null ? null : dec(value), material === null ? null : dec(material));
  return { value, material, profit, rate: ratio(profit, totals.kg) };
}

function profitKpis(totals: Totals, previous: Totals | null): ReportKpi[] {
  const current = figures(totals);
  const prior = previous && figures(previous);
  const recorded = { source: "recorded", table: "item" } as const;
  const estimated = { source: "estimated", table: "item" } as const;
  return [
    kpi("bales", "Bales", totals.bales, {
      ...recorded,
      kind: "bales",
      note: "Finished bales.",
      previous: previous?.bales,
    }),
    kpi("kg", "KG", totals.kg, {
      ...recorded,
      kind: "kg",
      note: "Weight of finished bales.",
      previous: previous?.kg,
    }),
    kpi("value", "Value", current.value, {
      ...estimated,
      kind: "money",
      note: "Finished bales at the selected prices.",
      previous: prior?.value,
    }),
    kpi("material", "Material", current.material, {
      ...recorded,
      kind: "money",
      note: "Material in finished bales.",
      previous: prior?.material,
    }),
    kpi("profit", "Profit", current.profit, {
      ...estimated,
      kind: "money",
      note: "Value minus Material.",
      previous: prior?.profit,
      tone: profitTone(current.profit),
    }),
    kpi("profit_kg", "Profit / KG", current.rate, {
      ...estimated,
      kind: "rate",
      note: "Profit divided by finished KG.",
      previous: prior?.rate,
      tone: profitTone(current.rate),
    }),
  ];
}

async function withFinalizedContainers(context: ReportContext, table: ReportTable): Promise<ReportTable> {
  // Count independently of bale production dates and bale scans.
  const groups = resultRows<{ destination: string; containers: number }>(
    await db.execute(sql`
      SELECT COALESCE(NULLIF(BTRIM(destination), ''), 'No destination') AS destination,
             COUNT(DISTINCT UPPER(BTRIM(container_number)))::int AS containers
        FROM customer_orders
       WHERE company_id = ${context.companyId} AND deleted_at IS NULL
         AND status IN ('FINALIZED', 'DISPATCHED', 'SOLD', 'INVOICED', 'COMPLETED')
         AND NULLIF(BTRIM(container_number), '') IS NOT NULL
         AND (finalized_at AT TIME ZONE 'UTC' AT TIME ZONE ${context.timezone})::date
             BETWEEN ${context.from}::date AND ${context.to}::date
       GROUP BY 1
    `)
  );
  const counts = new Map(groups.map(({ destination, containers }) => [destination, containers]));
  const rows: ReportRow[] = table.rows.map((row) => {
    const name = String(row.label);
    const containers = counts.get(name) ?? 0;
    counts.delete(name);
    return { ...row, containers };
  });
  for (const [label, containers] of counts) {
    rows.push({
      label,
      key: null,
      containers,
      bales: 0,
      kg: 0,
      value: 0,
      material: 0,
      profit: 0,
      profit_kg: null,
      unpriced: 0,
    });
  }
  const columns = [...table.columns];
  columns.splice(1, 0, col("containers", "Finalized containers", "count"));
  return {
    ...table,
    columns,
    rows,
    note: "Containers are counted by finalization date. Bales and amounts use production dates. " + (table.note ?? ""),
  };
}

export async function liveProfitReport(context: ReportContext): Promise<IntelligenceReport> {
  const before = previousContext(context);
  const model = await loadProfitModel(context);
  const previous = context.allTime ? null : (await loadProfitModel(before)).totals;
  const kpis = profitKpis(model.totals, previous);
  // Use the period figures before rounding individual rows to cents.
  const total: ReportRow = { label: "Total" };
  for (const entry of kpis) total[entry.id] = entry.value;
  const suppliers = await supplierFacts(context.companyId, model.facts.batch);
  const { facts } = model;
  const daySpec = {
    id: "day",
    title: "By date",
    first: "Date",
    facts: facts.day,
    detail: "day",
  };
  const day = breakdownTable(context, model, daySpec);
  const table = (
    id: "item" | "category" | "grade" | "batch" | "destination" | "department",
    title: string,
    first: string
  ) => breakdownTable(context, model, { id, title, first, facts: facts[id], detail: id });
  return report(context, "live-profit", {
    previous: context.allTime ? undefined : before,
    kpis,
    charts: [],
    tables: [
      materialTable(model),
      day,
      { ...table("item", "By item", "Item"), total },
      { ...table("category", "By category", "Category"), total },
      table("grade", "By grade", "Grade"),
      table("batch", "By mix batch", "Mix batch"),
      breakdownTable(context, model, {
        id: "supplier",
        title: "By raw material supplier",
        first: "Supplier",
        facts: suppliers,
        note: "Estimated: each batch's output is divided by the KG its suppliers put in.",
      }),
      await withFinalizedContainers(context, { ...table("destination", "By destination", "Destination"), total }),
      table("department", "By department", "Department"),
    ],
  });
}
