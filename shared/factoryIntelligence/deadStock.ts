/** Classification rules of Dead Stock Detection. Recommendations only: nothing acts on them. */
import type { IntelligenceConfig } from "./config";

export type StockClass =
  | "Fast Moving"
  | "Normal"
  | "Slow Moving"
  | "At Risk"
  | "Potential Dead Stock"
  | "Confirmed by Owner"
  | "Insufficient Data";

export interface StockSignals {
  bales: number;
  /** Age in days of the oldest bale in stock; null when no production date is recorded. */
  oldestDays: number | null;
  /** Days since the item was first produced. */
  historyDays: number | null;
  daysWithoutDemand: number | null;
  /** Bales sold in the demand window and in the window before it. */
  sold: number;
  soldBefore: number;
  produced: number;
  monthlyDemand: number;
  confirmed: boolean;
}

export interface StockVerdict {
  classification: StockClass;
  reasons: string[];
  action: string;
  coverageMonths: number | null;
  sellThroughPercent: number | null;
}

type Rules = IntelligenceConfig["deadStock"];

/** Figures every rule needs, worked out once. */
function measure(signals: StockSignals, rules: Rules) {
  const available = signals.bales + signals.sold;
  return {
    coverageMonths: signals.monthlyDemand > 0 ? signals.bales / signals.monthlyDemand : null,
    sellThroughPercent: available > 0 ? (signals.sold / available) * 100 : null,
    declining: signals.soldBefore > 0 && signals.sold < (signals.soldBefore * rules.decliningPercent) / 100,
    idleDays: signals.daysWithoutDemand ?? signals.historyDays,
  };
}
type Measures = ReturnType<typeof measure>;

/** A missing figure never meets a limit. */
const atLeast = (value: number | null, limit: number) => value !== null && value >= limit;
const above = (value: number | null, limit: number) => value !== null && value > limit;
const below = (value: number | null, limit: number) => value !== null && value < limit;

function reasonsFor(signals: StockSignals, rules: Rules, measures: Measures): string[] {
  const { coverageMonths, sellThroughPercent, declining, idleDays } = measures;
  const found: [boolean, string][] = [
    [atLeast(idleDays, rules.noDemandDays), `No outside sale for ${idleDays} days`],
    [above(signals.oldestDays, rules.ageDays), `Oldest bale is ${signals.oldestDays} days old`],
    [above(coverageMonths, rules.coverageMonths), `Stock covers ${coverageMonths?.toFixed(1)} months of demand`],
    [
      below(sellThroughPercent, rules.lowSellThroughPercent),
      `Only ${sellThroughPercent?.toFixed(0)}% of available bales sold`,
    ],
    [declining, `Sales fell from ${signals.soldBefore} to ${signals.sold} bales`],
    [
      signals.produced > 0 && signals.produced > signals.sold * 2,
      `Still produced: ${signals.produced} bales against ${signals.sold} sold`,
    ],
  ];
  return found.flatMap(([applies, text]) => (applies ? [text] : []));
}

function paceOf(coverageMonths: number, rules: Rules): StockClass {
  if (coverageMonths > rules.slowCoverageMonths) return "Slow Moving";
  return coverageMonths <= rules.fastCoverageMonths ? "Fast Moving" : "Normal";
}

function classOf(signals: StockSignals, rules: Rules, measures: Measures, reasons: number): StockClass {
  const { coverageMonths, declining, idleDays } = measures;
  const { historyDays } = signals;
  if (signals.confirmed) return "Confirmed by Owner";
  if (historyDays === null || (historyDays < rules.minimumHistoryDays && signals.sold === 0))
    return "Insufficient Data";
  if (atLeast(idleDays, rules.noDemandDays)) return "Potential Dead Stock";
  if (coverageMonths === null || coverageMonths > rules.coverageMonths || (declining && reasons > 1)) return "At Risk";
  return paceOf(coverageMonths, rules);
}

function recommend(classification: StockClass, signals: StockSignals, declining: boolean): string {
  if (classification === "Insufficient Data") return "Wait for more sales history";
  if (classification === "Fast Moving")
    return signals.produced < signals.sold ? "Review production: demand is above output" : "Keep producing";
  if (classification === "Normal") return "No action";
  if (classification === "Potential Dead Stock" || classification === "Confirmed by Owner")
    return signals.produced > 0
      ? "Stop production temporarily and sell existing stock first"
      : "Review the price or offer it to another destination";
  if (signals.produced > signals.sold) return "Reduce production and sell existing stock first";
  return declining ? "Review demand and destinations" : "Sell existing stock first";
}

export function classifyStock(signals: StockSignals, rules: Rules): StockVerdict {
  const measures = measure(signals, rules);
  const reasons = reasonsFor(signals, rules, measures);
  const classification = classOf(signals, rules, measures, reasons.length);
  return {
    classification,
    reasons,
    action: recommend(classification, signals, measures.declining),
    coverageMonths: measures.coverageMonths,
    sellThroughPercent: measures.sellThroughPercent,
  };
}
