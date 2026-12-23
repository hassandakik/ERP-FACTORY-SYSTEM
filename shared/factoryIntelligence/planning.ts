/** Production planning arithmetic. It suggests quantities and never creates orders, transfers or reservations. */
import Decimal from "decimal.js";
import { addDays, isWorkday } from "./calendar";
import type { IntelligenceConfig } from "./config";

export interface DemandLine {
  item: string;
  destinationId: number;
  /** Bales sold there in the demand window. */
  sold: number;
  /** Days of the window the item was actually on sale there. */
  soldDays: number;
  stock: number;
  /** Confirmed goods on the way; null when the reader may not see them. */
  incoming: number | null;
  /** Open customer requirements for this destination that no bale is assigned to yet. */
  requirements: number;
}

export interface PlanRules {
  coverageDays: number;
  safetyDays: number;
  leadTimeDays: number;
}

export interface PlanLine extends DemandLine {
  dailyDemand: number;
  forecast: number;
  safety: number;
  targetStock: number;
  /** Free factory bales set aside for this line; a bale is never given to two destinations. */
  allocated: number;
  recommended: number;
  daysOfStock: number | null;
  priority: "High" | "Medium" | "Low" | "None";
  confidence: "High" | "Medium" | "Low";
  reason: string;
}

const ceil = (value: Decimal.Value) => new Decimal(value).toDecimalPlaces(6).ceil().toNumber();

function need(line: DemandLine, rules: PlanRules) {
  const dailyDemand = line.soldDays > 0 ? new Decimal(Math.max(line.sold, 0)).div(line.soldDays) : new Decimal(0);
  // Production made now arrives after the lead time, so the forecast covers that wait as well.
  const forecast = dailyDemand.times(rules.coverageDays + rules.leadTimeDays);
  const safety = dailyDemand.times(rules.safetyDays);
  const targetStock = forecast.plus(safety);
  const held = new Decimal(Math.max(line.stock, 0)).plus(line.incoming ?? 0);
  return { dailyDemand, forecast, safety, targetStock, held, short: targetStock.plus(line.requirements).minus(held) };
}

function confidenceOf(line: DemandLine): PlanLine["confidence"] {
  if (line.incoming === null || line.stock < 0 || line.soldDays < 30) return "Low";
  return line.sold >= 10 && line.soldDays >= 60 ? "High" : "Medium";
}

/** Free factory stock goes first to the destination that runs out soonest. */
export function planProduction(
  lines: readonly DemandLine[],
  freeStock: ReadonlyMap<string, number>,
  rules: PlanRules
): PlanLine[] {
  const free = new Map(freeStock);
  const ranked = lines
    .map((line) => {
      const wanted = need(line, rules);
      const daysOfStock = wanted.dailyDemand.isZero() ? null : wanted.held.div(wanted.dailyDemand).toNumber();
      return { line, wanted, daysOfStock };
    })
    .sort(
      (a, b) => (a.daysOfStock ?? Infinity) - (b.daysOfStock ?? Infinity) || a.line.destinationId - b.line.destinationId
    );
  return ranked.map(({ line, wanted, daysOfStock }) => {
    const short = Math.max(0, ceil(wanted.short));
    const allocated = Math.min(short, Math.max(0, free.get(line.item) ?? 0));
    free.set(line.item, (free.get(line.item) ?? 0) - allocated);
    const recommended = short - allocated;
    const priority =
      recommended === 0
        ? "None"
        : line.requirements > 0 || (daysOfStock !== null && daysOfStock < rules.leadTimeDays)
          ? "High"
          : daysOfStock !== null && daysOfStock < rules.leadTimeDays + rules.safetyDays
            ? "Medium"
            : "Low";
    return {
      ...line,
      dailyDemand: wanted.dailyDemand.toNumber(),
      forecast: ceil(wanted.forecast),
      safety: ceil(wanted.safety),
      targetStock: ceil(wanted.targetStock),
      allocated,
      recommended,
      daysOfStock,
      priority,
      confidence: confidenceOf(line),
      reason: reasonOf(line, short, allocated, daysOfStock),
    };
  });
}

function reasonOf(line: DemandLine, short: number, allocated: number, daysOfStock: number | null): string {
  if (short === 0) return "Stock and goods in transit cover the forecast";
  const parts = [daysOfStock === null ? "No recent sales" : `Stock and transit last ${Math.floor(daysOfStock)} days`];
  if (line.requirements > 0) parts.push(`${line.requirements} bales on open orders`);
  if (allocated > 0) parts.push(`${allocated} bales can come from factory stock`);
  if (line.incoming === null) parts.push("goods in transit are not visible to you");
  return parts.join("; ");
}

export interface PlannedJob {
  key: string;
  label: string;
  kg: number;
  bales: number;
}
export interface PlannedDay {
  day: string;
  jobs: { job: PlannedJob; kg: number }[];
  kg: number;
}

/** Fills working days in priority order up to the daily capacity; what does not fit is returned as KG left over. */
export function scheduleJobs(
  jobs: readonly PlannedJob[],
  start: string,
  capacityKg: number,
  schedule: IntelligenceConfig["schedule"],
  maxDays = 92
): { days: PlannedDay[]; unscheduledKg: number } {
  const days: PlannedDay[] = [];
  const queue = jobs.map((job) => ({ job, left: job.kg })).filter((entry) => entry.left > 0);
  if (capacityKg <= 0) return { days, unscheduledKg: queue.reduce((sum, entry) => sum + entry.left, 0) };
  for (let offset = 0, day = start; offset < maxDays && queue.length > 0; offset += 1, day = addDays(start, offset)) {
    if (!isWorkday(day, schedule)) continue;
    let room = capacityKg;
    const planned: PlannedDay = { day, jobs: [], kg: 0 };
    while (room > 0.0005 && queue.length > 0) {
      const kg = Math.min(room, queue[0].left);
      planned.jobs.push({ job: queue[0].job, kg });
      planned.kg += kg;
      room -= kg;
      queue[0].left -= kg;
      if (queue[0].left <= 0.0005) queue.shift();
    }
    days.push(planned);
  }
  return { days, unscheduledKg: queue.reduce((sum, entry) => sum + entry.left, 0) };
}

export interface MixNeed {
  category: string;
  wantedKg: number;
  /** Share of finished KG this category had in recent production. */
  share: number;
}

/**
 * Sorting one mix yields every category at once, so the raw KG is set by the category that is hardest to
 * get, and the rest is output nobody asked for. A category without history cannot size the mix.
 */
export function rawMixFor(needs: readonly MixNeed[], yieldRate: number | null) {
  const sized = needs.filter((entry) => entry.wantedKg > 0 && entry.share > 0);
  const finishedKg = sized.reduce((most, entry) => Math.max(most, entry.wantedKg / entry.share), 0);
  return {
    finishedKg,
    rawKg: yieldRate !== null && yieldRate > 0 ? finishedKg / yieldRate : null,
    outputs: needs.map((entry) => ({
      ...entry,
      expectedKg: finishedKg * entry.share,
      extraKg: Math.max(0, finishedKg * entry.share - entry.wantedKg),
    })),
    withoutHistory: needs.filter((entry) => entry.wantedKg > 0 && entry.share <= 0).map((entry) => entry.category),
  };
}
