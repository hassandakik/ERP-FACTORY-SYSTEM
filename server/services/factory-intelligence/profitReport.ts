/** Live Factory Profit: totals, how they differ from the Overview's Production Profit, and breakdowns. */
import type { IntelligenceReport, ReportChart, ReportKpi, ReportRow } from "@shared/factoryIntelligence/report";
import { addDays } from "@shared/factoryIntelligence/calendar";
import { type Amount, dec, ratio } from "./decimal";
import { loadOverviewProfit, loadProfitModel } from "./profitModel";
import { kpi, profitTone, report } from "./reportBuilder";
import { profitHeadline } from "./headlines";
import { previousContext, type ReportContext, withPeriod } from "./reportContext";
import { costTable, overviewTable, materialTable, breakdownTable, supplierFacts, trendRows } from "./profitTables";

export const TREND_DAYS = 14;
type DaySpec = Parameters<typeof breakdownTable>[2];
type Totals = Awaited<ReturnType<typeof loadProfitModel>>["totals"];
type Overview = Awaited<ReturnType<typeof loadOverviewProfit>>;

function unitKpis(totals: Totals): ReportKpi[] {
  const perKg = (value: Amount) => ratio(value, totals.kg);
  const bales = dec(totals.bales);
  return [
    kpi("cost_kg", "Cost per KG", perKg(totals.totalCost), {
      kind: "rate",
      source: "estimated",
      note: "Total cost ÷ finished KG.",
      table: "costs",
    }),
    kpi("profit_kg", "Profit per KG", perKg(totals.operatingProfit), {
      kind: "rate",
      source: "estimated",
      note: "Operating profit ÷ finished KG.",
      table: "item",
    }),
    kpi("cost_bale", "Cost per bale", ratio(totals.totalCost, bales), {
      kind: "money",
      source: "estimated",
      note: "Total cost ÷ bales.",
      table: "costs",
    }),
    kpi("profit_bale", "Profit per bale", ratio(totals.operatingProfit, bales), {
      kind: "money",
      source: "estimated",
      note: "Operating profit ÷ bales.",
      table: "item",
    }),
  ];
}

function profitKpis(totals: Totals, previous: Totals | null, overview: Overview): ReportKpi[] {
  return [
    kpi("value", "Production value", totals.value, {
      kind: "money",
      source: "estimated",
      note: "Finished bales × the configured price.",
      previous: previous?.value,
      table: "item",
    }),
    kpi("cost", "Total production cost", totals.totalCost, {
      kind: "money",
      source: "estimated",
      note: "Material, waste, labor and expenses.",
      previous: previous?.totalCost,
      table: "costs",
    }),
    kpi("gross", "Gross production profit", totals.grossProfit, {
      kind: "money",
      source: "estimated",
      note: "Value less direct costs.",
      previous: previous?.grossProfit,
      tone: profitTone(totals.grossProfit),
      table: "costs",
    }),
    kpi("operating", "Operating profit", totals.operatingProfit, {
      kind: "money",
      source: "estimated",
      note: "Gross profit less indirect costs. Not the realized accounting profit.",
      previous: previous?.operatingProfit,
      tone: profitTone(totals.operatingProfit),
      table: "overview",
    }),
    kpi("margin", "Operating margin", totals.marginPercent, {
      kind: "percent",
      source: "estimated",
      note: "Operating profit ÷ production value.",
      previous: previous?.marginPercent,
      tone: profitTone(totals.marginPercent),
    }),
    kpi("kg", "Finished KG", totals.kg, {
      kind: "kg",
      source: "recorded",
      note: "Weight of the bales produced.",
      previous: previous?.kg,
      table: "item",
    }),
    ...unitKpis(totals),
    kpi("overview_profit", "Production Profit (Overview)", overview.profit, {
      kind: "money",
      source: "recorded",
      note: "The existing Overview figure: value less material only.",
      table: "overview",
    }),
  ];
}

/** One day is a single point, so its charts show the two weeks that lead to it. */
async function recentRows(context: ReportContext, spec: DaySpec): Promise<ReportRow[]> {
  const recent = withPeriod(context, addDays(context.to, 1 - TREND_DAYS), context.to);
  const wide = await loadProfitModel(recent);
  return breakdownTable(recent, wide, { ...spec, facts: wide.facts.day }).rows;
}

async function profitCharts(context: ReportContext, spec: DaySpec, days: ReportRow[]): Promise<ReportChart[]> {
  const single = context.from === context.to;
  const trend = single ? await recentRows(context, spec) : days;
  return [
    {
      id: "trend",
      title: single ? `Value and cost, last ${TREND_DAYS} days` : "Value and cost",
      type: "line",
      kind: "money",
      labelKey: "label",
      series: [
        { key: "value", label: "Value" },
        { key: "cost", label: "Cost" },
      ],
      rows: trendRows(context, trend, ["value", "cost"]),
    },
    {
      id: "profit",
      title: single ? `Operating profit, last ${TREND_DAYS} days` : "Operating profit",
      type: "bar",
      kind: "money",
      labelKey: "label",
      series: [{ key: "profit", label: "Profit" }],
      rows: trendRows(context, trend, ["profit"]),
    },
  ];
}

export async function liveProfitReport(context: ReportContext): Promise<IntelligenceReport> {
  const before = previousContext(context);
  const model = await loadProfitModel(context);
  const previous = context.allTime ? null : (await loadProfitModel(before)).totals;
  const overview = await loadOverviewProfit(context, model);
  const suppliers = await supplierFacts(context.companyId, model.facts.batch);
  const { facts } = model;
  const daySpec = {
    id: "day",
    title: "By date",
    first: "Date",
    facts: facts.day,
    detail: "day",
    note: "Labor is the day's own labor; waste and expenses are shared by KG.",
  };
  const day = breakdownTable(context, model, daySpec);
  const table = (
    id: "item" | "category" | "grade" | "batch" | "destination" | "department",
    title: string,
    first: string
  ) => breakdownTable(context, model, { id, title, first, facts: facts[id], detail: id });
  return report(context, "live-profit", {
    previous: context.allTime ? undefined : before,
    headline: profitHeadline(context, model.totals, previous ? { totals: previous, period: before } : null),
    kpis: profitKpis(model.totals, previous, overview),
    charts: await profitCharts(context, daySpec, day.rows),
    tables: [
      costTable(model),
      overviewTable(model, overview),
      materialTable(model),
      day,
      table("item", "By item", "Item"),
      table("category", "By category", "Category"),
      table("grade", "By grade", "Grade"),
      table("batch", "By mix batch", "Mix batch"),
      breakdownTable(context, model, {
        id: "supplier",
        title: "By raw material supplier",
        first: "Supplier",
        facts: suppliers,
        note: "Estimated: each batch's output is divided by the KG its suppliers put in.",
      }),
      table("destination", "By destination", "Destination"),
      table("department", "By department", "Department"),
    ],
  });
}
