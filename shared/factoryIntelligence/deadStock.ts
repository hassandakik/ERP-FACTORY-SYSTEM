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

function signalsOf(signals: StockSignals, rules: Rules, coverageMonths: number | null, sellThrough: number | null) {
  const reasons: string[] = [];
  const idle = signals.daysWithoutDemand ?? signals.historyDays;
  if (idle !== null && idle >= rules.noDemandDays) reasons.push(`No outside sale for ${idle} days`);
  if (signals.oldestDays !== null && signals.oldestDays > rules.ageDays)
    reasons.push(`Oldest bale is ${signals.oldestDays} days old`);
  if (coverageMonths !== null && coverageMonths > rules.coverageMonths)
    reasons.push(`Stock covers ${coverageMonths.toFixed(1)} months of demand`);
  if (sellThrough !== null && sellThrough < rules.lowSellThroughPercent)
    reasons.push(`Only ${sellThrough.toFixed(0)}% of available bales sold`);
  if (signals.soldBefore > 0 && signals.sold < (signals.soldBefore * rules.decliningPercent) / 100)
    reasons.push(`Sales fell from ${signals.soldBefore} to ${signals.sold} bales`);
  if (signals.produced > 0 && signals.produced > signals.sold * 2)
    reasons.push(`Still produced: ${signals.produced} bales against ${signals.sold} sold`);
  return reasons;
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
  const coverageMonths = signals.monthlyDemand > 0 ? signals.bales / signals.monthlyDemand : null;
  const available = signals.bales + signals.sold;
  const sellThroughPercent = available > 0 ? (signals.sold / available) * 100 : null;
  const reasons = signalsOf(signals, rules, coverageMonths, sellThroughPercent);
  const declining = signals.soldBefore > 0 && signals.sold < (signals.soldBefore * rules.decliningPercent) / 100;
  const idle = signals.daysWithoutDemand ?? signals.historyDays;
  let classification: StockClass;
  if (signals.confirmed) classification = "Confirmed by Owner";
  else if (signals.historyDays === null || (signals.historyDays < rules.minimumHistoryDays && signals.sold === 0))
    classification = "Insufficient Data";
  else if (idle !== null && idle >= rules.noDemandDays) classification = "Potential Dead Stock";
  else if (coverageMonths === null || coverageMonths > rules.coverageMonths || (declining && reasons.length > 1))
    classification = "At Risk";
  else if (coverageMonths > rules.slowCoverageMonths) classification = "Slow Moving";
  else if (coverageMonths <= rules.fastCoverageMonths) classification = "Fast Moving";
  else classification = "Normal";
  return {
    classification,
    reasons,
    action: recommend(classification, signals, declining),
    coverageMonths,
    sellThroughPercent,
  };
}
