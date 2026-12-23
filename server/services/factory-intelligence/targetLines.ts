/** Expected vs Actual: one line per item, worker, machine, batch, hour or period, with its target and variance. */
import type Decimal from "decimal.js";
import { eq, and } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { factoryPressingMachines } from "@shared/schema";
import {
  addDays,
  daysBetween,
  elapsedMinutes,
  isWorkday,
  eachDay,
  scheduledMinutes,
} from "@shared/factoryIntelligence/calendar";
import type { ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { sqlArray } from "../../lib/sqlArray";
import { loadProductionPeriodSummary } from "../factory/productionPeriodSummary";
import { type Amount, dec, minus, percentOf, ratio, times, ZERO } from "./decimal";
import { EMPTY_FACT, type ProductionFact, type ProductionFacts, totalFact } from "./productionFacts";
import { cell, col } from "./reportBuilder";
import { type ReportContext, warn } from "./reportContext";
import { type FactoryTarget, NO_TARGET, type StoredTarget, storedTarget, type Target } from "./targetPlan";

export type TargetStatus = "On target" | "Near target" | "Below target" | "No target";

export function targetStatus(achievement: Amount, config: ReportContext["config"]["targets"]): TargetStatus {
  if (achievement === null) return "No target";
  if (achievement.gte(config.onTargetPercent)) return "On target";
  return achievement.gte(config.nearTargetPercent) ? "Near target" : "Below target";
}

export interface Line {
  key: string;
  label: string;
  category?: string | null;
  kg: Target;
  bales: Target;
  made: ProductionFact;
  /** Value per KG used for the expected value. */
  valuePerKg: Amount;
  source: string;
}

function columns(first: string, selling: boolean) {
  return [
    col("label", first),
    col("expected_kg", "Expected KG by now", "kg"),
    col("full_kg", "Full target KG", "kg"),
    col("actual_kg", "Actual KG", "kg"),
    col("diff_kg", "KG difference", "kg"),
    col("expected_bales", "Expected bales by now", "bales"),
    col("actual_bales", "Actual bales", "bales"),
    col("diff_bales", "Bales difference", "bales"),
    col("achievement", "Achievement %", "percent"),
    ...(selling
      ? [
          col("expected_value", "Expected value", "money", { optional: true }),
          col("actual_value", "Actual value", "money", { optional: true }),
          col("diff_value", "Value difference", "money", { optional: true }),
        ]
      : []),
    col("status", "Status"),
    col("source", "Target source"),
  ];
}

export function lineRow(context: ReportContext, line: Line): ReportRow {
  const { made } = line;
  const bales = dec(made.bales);
  const achievement = percentOf(made.kg, line.kg.due) ?? percentOf(bales, line.bales.due);
  const expectedValue = times(line.kg.due, line.valuePerKg);
  const actualValue = made.bales === 0 ? ZERO : made.value;
  return {
    key: line.key,
    label: line.label,
    category: line.category ?? null,
    expected_kg: cell(line.kg.due, "kg"),
    full_kg: cell(line.kg.full, "kg"),
    actual_kg: cell(made.kg, "kg"),
    diff_kg: cell(minus(made.kg, line.kg.due), "kg"),
    expected_bales: cell(line.bales.due, "bales"),
    actual_bales: made.bales,
    diff_bales: cell(minus(bales, line.bales.due), "bales"),
    achievement: cell(achievement, "percent"),
    ...(context.selling
      ? {
          expected_value: cell(expectedValue, "money"),
          actual_value: cell(actualValue, "money"),
          diff_value: cell(minus(actualValue, expectedValue), "money"),
        }
      : {}),
    status: targetStatus(achievement, context.config.targets),
    source: line.source,
  };
}

export const valuePerKg = (fact: ProductionFact): Amount => ratio(fact.value, fact.kg.minus(fact.unpricedKg));

export function share(target: Target, part: Amount): Target {
  return { full: times(target.full, part), due: times(target.due, part) };
}

type Direct = { kg: Target; bales: Target };
const OWN = "Analytical target";
const isSet = ({ kg, bales }: Direct) => kg.full !== null || bales.full !== null;
const ownSource = (direct: Direct) => (isSet(direct) ? OWN : "None");
const kgPerBaleOf = (fact: ProductionFact) => ratio(fact.kg, dec(fact.bales));

/** The line's share of the factory target, in KG and in bales of its usual weight. */
function estimatedTarget(kg: Target, before: ProductionFact, made: ProductionFact) {
  const kgPerBale = kgPerBaleOf(before) ?? kgPerBaleOf(made);
  const bales = { full: ratio(kg.full, kgPerBale), due: ratio(kg.due, kgPerBale) };
  return { kg, bales, source: kg.full === null ? "None" : "Estimated from recent mix" };
}

export type Mixable = "item" | "category" | "grade" | "department";

/** Own target when one is set; otherwise the factory target divided by the recent production mix. */
export function mixLines(
  context: ReportContext,
  dimension: Mixable,
  { facts, history }: { facts: ProductionFacts; history: ProductionFacts },
  target: FactoryTarget,
  stored: readonly StoredTarget[]
): Line[] {
  const now = new Map(facts[dimension].map((fact) => [fact.key, fact]));
  const past = new Map(history[dimension].map((fact) => [fact.key, fact]));
  const historyKg = totalFact(history).kg;
  const own = stored.filter((row) => row.dimension === dimension).map((row) => row.dimensionKey);
  return [...new Set([...now.keys(), ...past.keys(), ...own])]
    .map((key): Line => {
      const before = past.get(key) ?? EMPTY_FACT;
      const made = now.get(key) ?? { ...EMPTY_FACT, key, label: before.label || key };
      const direct = storedTarget(context, stored, dimension, key);
      const estimate = share(target.kg, ratio(before.kg, historyKg));
      return {
        key,
        label: made.label || key,
        category: made.category ?? before.category,
        ...(isSet(direct) ? { ...direct, source: OWN } : estimatedTarget(estimate, before, made)),
        made,
        valuePerKg: valuePerKg(made) ?? valuePerKg(before),
      };
    })
    .sort((a, b) => (b.kg.due ?? b.made.kg).comparedTo(a.kg.due ?? a.made.kg));
}

export async function machineLines(
  context: ReportContext,
  facts: ProductionFacts,
  stored: readonly StoredTarget[]
): Promise<Line[]> {
  const machines = await db
    .select()
    .from(factoryPressingMachines)
    .where(and(eq(factoryPressingMachines.companyId, context.companyId), eq(factoryPressingMachines.active, true)));
  const { schedule } = context.config;
  let full = 0;
  let due = 0;
  for (const day of eachDay(context.from, context.to)) {
    if (!isWorkday(day, schedule)) continue;
    full += scheduledMinutes(schedule);
    if (day < context.today) due += scheduledMinutes(schedule);
    else if (day === context.today) due += elapsedMinutes(schedule, context.minuteNow);
  }
  const made = new Map(facts.machine.map((fact) => [fact.key, fact]));
  const lines = machines.map((machine): Line => {
    const key = String(machine.id);
    const direct = storedTarget(context, stored, "machine", key);
    const hourly = machine.targetBalesPerHour === null ? null : dec(machine.targetBalesPerHour);
    const machineTarget = { full: hourly?.times(full).div(60) ?? null, due: hourly?.times(due).div(60) ?? null };
    const fact = made.get(key) ?? { ...EMPTY_FACT, key };
    made.delete(key);
    return {
      key,
      label: machine.name,
      kg: direct.kg,
      bales: hourly === null ? direct.bales : machineTarget,
      made: fact,
      valuePerKg: valuePerKg(fact),
      source: hourly !== null ? "Machine target" : ownSource(direct),
    };
  });
  const rest = [...made.values()].map((fact): Line => ({
    key: fact.key,
    label: fact.label,
    kg: NO_TARGET,
    bales: NO_TARGET,
    made: fact,
    valuePerKg: valuePerKg(fact),
    source: "None",
  }));
  return [...lines, ...rest];
}

function workerTarget(direct: Direct, target: Amount, progress: Decimal) {
  if (target === null) return { ...direct, source: ownSource(direct) };
  return { kg: direct.kg, bales: { full: target, due: target.times(progress) }, source: "Worker target" };
}

export async function workerLines(
  context: ReportContext,
  facts: ProductionFacts,
  stored: readonly StoredTarget[]
): Promise<Line[]> {
  const workers = resultRows<{ id: number; name: string }>(
    await db.execute(sql`SELECT id, full_name AS name FROM factory_workers WHERE company_id = ${context.companyId}
      AND (active OR id = ANY(${sqlArray([0, ...facts.worker.map((fact) => Number(fact.key)).filter(Number.isSafeInteger)])}))`)
  );
  const withinLimit = daysBetween(context.from, context.to) <= 30;
  if (!withinLimit)
    warn(context, "worker_targets_period", "Worker targets are shown for periods of up to 31 days.", "info");
  const summary = withinLimit
    ? await loadProductionPeriodSummary(
        context.companyId,
        context.from,
        context.to,
        workers.map((worker) => Number(worker.id))
      )
    : new Map();
  const made = new Map(facts.worker.map((fact) => [fact.key, fact]));
  const today = summary.size > 0 && context.to >= context.today && context.from === context.today;
  const progress = dec(elapsedMinutes(context.config.schedule, context.minuteNow)).div(
    scheduledMinutes(context.config.schedule)
  );
  return workers.flatMap((worker): Line[] => {
    const key = String(worker.id);
    const fact = made.get(key);
    const plan = summary.get(Number(worker.id));
    const direct = storedTarget(context, stored, "worker", key);
    const target: Amount = plan?.targetBales == null ? null : dec(plan.targetBales).minus(plan.absentTargetBales);
    if (!fact && target === null && !isSet(direct)) return [];
    return [
      {
        key,
        label: worker.name,
        category: plan?.category ?? null,
        ...workerTarget(direct, target, today ? progress : dec(1)),
        made: fact ?? { ...EMPTY_FACT, key },
        valuePerKg: fact ? valuePerKg(fact) : null,
      },
    ];
  });
}

type BatchRow = { id: number; name: string; kg: string };

/** What each batch should yield by category, from the recent category share of finished KG. */
export async function batchTable(
  context: ReportContext,
  facts: ProductionFacts,
  history: ProductionFacts,
  stored: readonly StoredTarget[]
) {
  const batches = resultRows<BatchRow>(
    await db.execute(sql`
      SELECT id, COALESCE(NULLIF(batch_code, ''), NULLIF(name, ''), 'Batch ' || id) AS name, total_weight_kg AS kg
        FROM factory_mix_batches
       WHERE company_id = ${context.companyId} AND deleted_at IS NULL
         AND id = ANY(${sqlArray([0, ...facts.batch.map((fact) => Number(fact.key)).filter(Number.isSafeInteger)])})`)
  );
  const wide = totalFact(history);
  const introduced = resultRows<{ kg: string }>(
    await db.execute(sql`SELECT COALESCE(SUM(total_weight_kg), 0) AS kg FROM factory_mix_batches
      WHERE company_id = ${context.companyId} AND deleted_at IS NULL AND carry_forward_from_id IS NULL
        AND COALESCE(batch_date, created_at::date) BETWEEN ${addDays(context.from, -context.config.targets.historyDays)}::date AND ${addDays(context.from, -1)}::date`)
  )[0];
  const yieldRate = ratio(wide.kg, dec(introduced?.kg));
  const byId = new Map(batches.map((batch) => [String(batch.id), batch]));
  const lines = facts.batch.flatMap((fact): Line[] => {
    const batch = byId.get(fact.key);
    if (!batch) return [];
    const own = storedTarget(context, stored, "mix_batch", fact.key);
    const expected =
      own.kg.full ?? times(dec(batch.kg), yieldRate === null ? null : yieldRate.gt(1) ? dec(1) : yieldRate);
    return [
      {
        key: fact.key,
        label: batch.name,
        kg: own.kg.full === null ? { full: expected, due: expected } : own.kg,
        bales: own.bales,
        made: fact,
        valuePerKg: valuePerKg(fact),
        source: own.kg.full === null ? "Estimated from recent yield" : "Analytical target",
      },
    ];
  });
  return lines;
}

export function lineTable(
  context: ReportContext,
  spec: { id: string; title: string; first: string; detail: string; note?: string },
  lines: Line[]
): ReportTable {
  return {
    id: spec.id,
    title: spec.title,
    ...(spec.note ? { note: spec.note } : {}),
    columns: columns(spec.first, context.selling),
    rows: lines.map((line) => lineRow(context, line)),
    detail: { [spec.detail]: "key" },
  };
}
