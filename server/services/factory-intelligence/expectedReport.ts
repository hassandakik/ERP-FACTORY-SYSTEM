/** Expected vs Actual Production. Variance is always actual less what was due by now. */
import type Decimal from "decimal.js";
import { addDays, monthOf, weekStart } from "@shared/factoryIntelligence/calendar";
import type { IntelligenceReport, ReportKpi, ReportTable } from "@shared/factoryIntelligence/report";
import { type Amount, dec, minus, percentOf } from "./decimal";
import { dayForecast } from "./breakEvenModel";
import { loadProductionFacts, type ProductionFacts, totalFact } from "./productionFacts";
import { expectedCharts, periodLines, recentDays } from "./expectedCharts";
import { productionHeadline } from "./headlines";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { baleCte, UNASSIGNED } from "./baleSql";
import { col, kpi, report } from "./reportBuilder";
import { type ReportContext, warn, withPeriod } from "./reportContext";
import { loadPressingPlan, pressingKpis } from "./pressingPlan";
import {
  type FactoryTarget,
  loadFactoryTarget,
  loadStoredTargets,
  statusTone,
  targetStatus,
  type TargetSource,
} from "./targetPlan";
import { type Mixable, mixLines, batchTable, lineTable } from "./targetLines";

export const SOURCE_NOTE: Record<TargetSource, string> = {
  typical: "A typical day: the middle of the recent days of the same weekday.",
  analytical: "Analytical factory target.",
  assumption: "Daily KG target from the settings.",
  none: "No target is set for this period.",
};

export interface TargetSummary {
  target: FactoryTarget;
  achievement: Amount;
  expected: Decimal | null;
}

export async function loadTargetSummary(context: ReportContext, kg: Decimal): Promise<TargetSummary> {
  const target = await loadFactoryTarget(context, await loadStoredTargets(context.companyId, context.from, context.to));
  return { target, achievement: percentOf(kg, target.kg.due), expected: target.kg.due };
}

function expectedKpis(context: ReportContext, target: FactoryTarget, total: ReturnType<typeof totalFact>): ReportKpi[] {
  const achievement = percentOf(total.kg, target.kg.due);
  const status = targetStatus(achievement, context.config.targets);
  const today = context.from === context.today && context.to === context.today;
  const bales = dec(total.bales);
  return [
    kpi("achievement", "Target achievement", achievement, {
      kind: "percent",
      source: "recorded",
      note: "Actual KG ÷ KG due by now.",
      tone: statusTone(status),
      table: "day",
    }),
    kpi("actual", "Actual KG", total.kg, {
      kind: "kg",
      source: "recorded",
      note: "Finished bales of the period.",
      table: "item",
    }),
    kpi("due", "Expected KG by now", target.kg.due, {
      kind: "kg",
      source: "estimated",
      note: `${SOURCE_NOTE[target.source]} Counted up to the current time.`,
      table: "day",
    }),
    kpi("variance", "Variance KG", minus(total.kg, target.kg.due), {
      kind: "kg",
      source: "estimated",
      note: "Actual less expected by now.",
      table: "day",
    }),
    kpi("full", "Full target KG", target.kg.full, {
      kind: "kg",
      source: target.source === "typical" ? "estimated" : "recorded",
      note: `${SOURCE_NOTE[target.source]} The whole period.`,
    }),
    kpi("bales", "Actual bales", bales, { kind: "bales", source: "recorded", note: "Finished bales of the period." }),
    kpi("forecast", "Forecast end of day KG", today ? dayForecast(context, total.kg).endOfDayKg : null, {
      kind: "kg",
      source: "estimated",
      note: "Today at the average pace so far.",
    }),
  ];
}

/** Keep item targets at item level, even when several workers contributed. */
async function itemBreakdown(context: ReportContext, table: ReportTable): Promise<ReportTable> {
  const contributors = resultRows<{ item: string; categories: string; workers: string }>(
    await db.execute(sql`
      WITH ${baleCte(context)}, contributions AS (
        SELECT item, finalized_by,
               COALESCE(MAX(NULLIF(worker_name, '')), 'Worker #' || finalized_by::text, ${UNASSIGNED}) AS worker,
               COUNT(*) AS bales
          FROM bale GROUP BY item, finalized_by
      ), categories AS (
        SELECT item, string_agg(DISTINCT category, ', ' ORDER BY category) AS categories
          FROM bale GROUP BY item
      )
      SELECT item, categories.categories,
             string_agg(worker || ' (' || bales::text || ')', ', ' ORDER BY worker, finalized_by) AS workers
        FROM contributions JOIN categories USING (item)
       GROUP BY item, categories.categories
    `)
  );
  const byItem = new Map(contributors.map((entry) => [entry.item, entry]));
  return {
    ...table,
    title: "Item, category and worker",
    columns: [
      ...table.columns.slice(0, 1),
      col("category", "Category"),
      col("workers", "Worker (bales)"),
      ...table.columns.slice(1),
    ],
    rows: table.rows.map((row) => {
      const entry = byItem.get(String(row.key));
      return { ...row, category: entry?.categories ?? row.category ?? null, workers: entry?.workers ?? null };
    }),
  };
}

function timeTables(context: ReportContext, facts: ProductionFacts, target: FactoryTarget): ReportTable[] {
  return [
    lineTable(
      context,
      { id: "day", title: "By day", first: "Date", detail: "day" },
      periodLines(facts, target, (day) => day)
    ),
    {
      ...lineTable(
        context,
        { id: "week", title: "By week", first: "Week starting", detail: "day" },
        periodLines(facts, target, weekStart)
      ),
      detail: undefined,
    },
    {
      ...lineTable(
        context,
        { id: "month", title: "By month", first: "Month", detail: "day" },
        periodLines(facts, target, monthOf)
      ),
      detail: undefined,
    },
  ];
}

function noteTargets(context: ReportContext, target: FactoryTarget, historyBales: number) {
  const { historyDays } = context.config.targets;
  if (target.source === "none")
    warn(
      context,
      "no_target",
      "No factory target covers this period and nothing was made before it. Add a target here."
    );
  if (target.source === "typical")
    warn(
      context,
      "typical_target",
      `No factory target is set, so each day is compared with a typical day of the last ${historyDays} days. Add your own target below.`,
      "info"
    );
  if (historyBales === 0)
    warn(
      context,
      "no_history",
      `Nothing was produced in the previous ${historyDays} days, so the item mix cannot be estimated.`,
      "info"
    );
  if (!context.selling) context.warnings.delete("missing_prices");
}

export async function expectedReport(context: ReportContext): Promise<IntelligenceReport> {
  const historyDays = context.config.targets.historyDays;
  const [facts, history] = await Promise.all([
    loadProductionFacts(context),
    loadProductionFacts(withPeriod(context, addDays(context.from, -historyDays), addDays(context.from, -1))),
  ]);
  const stored = await loadStoredTargets(context.companyId, context.from, context.to);
  const target = await loadFactoryTarget(context, stored);
  const total = totalFact(facts);
  const recent = context.from === context.to ? await recentDays(context) : null;
  const pressing = await loadPressingPlan(context);
  noteTargets(context, target, totalFact(history).bales);
  const batches = await batchTable(context, facts, history, stored);
  const mixNote = `Without its own target, a line gets its share of the factory target from the previous ${historyDays} days (estimated).`;
  const mix = (id: Mixable, title: string, first: string) =>
    lineTable(
      context,
      { id, title, first, detail: id, note: mixNote },
      mixLines(context, id, { facts, history }, target, stored)
    );
  return report(context, "expected-actual", {
    headline: productionHeadline(context, total, target),
    kpis: [...expectedKpis(context, target, total), ...pressingKpis(context, pressing).map((entry) => ({ ...entry, table: undefined }))],
    charts: expectedCharts(context, facts, target, recent),
    tables: [
      await itemBreakdown(context, mix("item", "By item", "Item")),
      mix("grade", "By grade", "Grade"),
      mix("department", "By department", "Department"),
      lineTable(
        context,
        {
          id: "batch",
          title: "By mix batch",
          first: "Mix batch",
          detail: "batch",
          note: `Expected output is the batch weight × the yield of the previous ${historyDays} days (estimated).`,
        },
        batches
      ),
      ...timeTables(context, facts, target),
    ],
  });
}
