/**
 * Estimated operating profit of a period's production. It is analysis only and separate from the
 * realized accounting profit and from the Overview's Production Profit, which it is reconciled to.
 */
import type Decimal from "decimal.js";
import { EXPENSE_KIND_LABELS } from "@shared/factoryIntelligence/config";
import {
  calculateProductionProfit,
  calculateProductionWeightCost,
} from "../../routes/factory/bale-exports/production-value-math";
import { type Amount, dec, known, minus, percentOf, ratio, times, ZERO } from "./decimal";
import {
  type CostPart,
  type ExpenseLine,
  expenseParts,
  loadExpenseLines,
  loadMaterialFacts,
  type MaterialFacts,
  startedWorkdays,
} from "./costFacts";
import { type LaborFacts, loadLaborFacts } from "./laborFacts";
import { loadProductionFacts, type ProductionFact, type ProductionFacts, totalFact } from "./productionFacts";
import { type ReportContext, warn } from "./reportContext";

export interface LaborCost {
  direct: Amount;
  indirect: Amount;
  source: "recorded" | "estimated" | "missing";
}

export interface ProfitTotals {
  value: Amount;
  kg: Decimal;
  bales: number;
  materialCost: Amount;
  wasteCost: Amount;
  labor: LaborCost;
  parts: CostPart[];
  directCost: Amount;
  indirectCost: Decimal;
  totalCost: Amount;
  grossProfit: Amount;
  operatingProfit: Amount;
  marginPercent: Amount;
  fixedCost: Decimal;
  variableCost: Amount;
}

export interface ProfitModel {
  facts: ProductionFacts;
  material: MaterialFacts;
  laborFacts: LaborFacts | null;
  expenseLines: ExpenseLine[];
  workdays: number;
  totals: ProfitTotals;
}

export interface ProfitInput {
  total: Pick<ProductionFact, "kg" | "bales" | "value" | "baleCost" | "uncostedBales">;
  material: Pick<MaterialFacts, "ratePerKg" | "wasteKg">;
  labor: LaborCost;
  parts: CostPart[];
  config: Pick<ReportContext["config"], "rawCost" | "labor">;
}

const orZero = (value: Amount): Decimal => value ?? ZERO;

/** Material is matched to finished KG, so opening and closing Balance on Table never enter the profit. */
export function materialCost(input: Pick<ProfitInput, "total" | "material" | "config">): Amount {
  if (input.total.kg.isZero()) return ZERO;
  return input.config.rawCost.basis === "bale_cost"
    ? input.total.baleCost
    : times(input.total.kg, input.material.ratePerKg);
}

export function computeTotals(input: ProfitInput): ProfitTotals {
  const { total, material, labor, parts, config } = input;
  const raw = materialCost(input);
  const wasteCost =
    config.rawCost.includeWaste && !material.wasteKg.isZero() ? times(material.wasteKg, material.ratePerKg) : ZERO;
  const direct = parts.filter((part) => part.kind !== "indirect");
  const indirect = parts.filter((part) => part.kind === "indirect");
  const add = (sum: Decimal, value: Amount) => sum.plus(orZero(value));
  const directOther = direct.reduce((sum, part) => add(sum, part.amount), orZero(labor.direct)).plus(orZero(wasteCost));
  const directCost = raw === null ? null : raw.plus(directOther);
  const indirectCost = indirect.reduce((sum, part) => add(sum, part.amount), orZero(labor.indirect));
  // Nothing produced is a value of zero; bales without any price are a value that is not known.
  const value = total.bales === 0 ? ZERO : total.value;
  const grossProfit = minus(value, directCost);
  const operatingProfit = minus(grossProfit, indirectCost);
  const laborTotal = orZero(labor.direct).plus(orZero(labor.indirect));
  const laborFixed = config.labor.behaviour === "fixed";
  const fixedCost = parts.reduce((sum, part) => sum.plus(part.fixed), laborFixed ? laborTotal : ZERO);
  const variableOther = parts.reduce((sum, part) => sum.plus(part.variable), laborFixed ? ZERO : laborTotal);
  return {
    value,
    kg: total.kg,
    bales: total.bales,
    materialCost: raw,
    wasteCost,
    labor,
    parts,
    directCost,
    indirectCost,
    totalCost: directCost?.plus(indirectCost) ?? null,
    grossProfit,
    operatingProfit,
    marginPercent: percentOf(operatingProfit, value),
    fixedCost,
    variableCost: raw === null ? null : raw.plus(orZero(wasteCost)).plus(variableOther),
  };
}

export function laborCost(context: ReportContext, facts: LaborFacts | null, kg: Decimal): LaborCost {
  const { source, perKg } = context.config.labor;
  if (source === "per_kg") {
    const amount = times(known(perKg), kg);
    return {
      direct: amount,
      indirect: amount === null ? null : ZERO,
      source: amount === null ? "missing" : "estimated",
    };
  }
  const total = facts?.total[0];
  if (!total) return { direct: null, indirect: null, source: "missing" };
  return { direct: total.direct, indirect: total.indirect, source: source === "payroll" ? "recorded" : "estimated" };
}

function noteCosts(context: ReportContext, model: ProfitModel) {
  const { totals, material, expenseLines, facts } = model;
  const missing = totals.parts
    .filter((part) => part.source === "missing")
    .map((part) => EXPENSE_KIND_LABELS[part.kind]);
  if (totals.labor.source === "missing")
    warn(context, "missing_labor", "Labor is not in the cost because no attendance or payroll covers the period.");
  if (missing.length > 0)
    warn(
      context,
      "missing_costs",
      `Not in the cost because no account or assumption is configured: ${missing.join(", ")}. Profit is overstated by them.`
    );
  if (totals.kg.gt(0) && material.ratePerKg === null)
    warn(
      context,
      "material_cost_missing",
      "No mix batch carries a cost, so material cost and profit are unknown.",
      "critical"
    );
  if (material.uncostedBatches > 0)
    warn(context, "batches_without_cost", `${material.uncostedBatches} mix batches in this period have no cost.`);
  const uncosted = totalFact(facts).uncostedBales;
  if (context.config.rawCost.basis === "bale_cost" && uncosted > 0)
    warn(context, "bales_without_cost", `${uncosted} bales have no recorded cost, so material cost is understated.`);
  const payrollAccounts = expenseLines.filter((line) => /salar|wage|payroll|bonus/i.test(line.account));
  if (payrollAccounts.length > 0 && totals.labor.source !== "missing")
    warn(
      context,
      "labor_twice",
      `Labor is already counted from attendance or payroll. Check that these accounts are not the same cost: ${payrollAccounts.map((line) => line.account).join(", ")}.`
    );
}

export async function loadProfitModel(context: ReportContext): Promise<ProfitModel> {
  // Two at a time: a report must not take more than two pool connections.
  const [facts, material] = await Promise.all([loadProductionFacts(context), loadMaterialFacts(context)]);
  const [laborFacts, expenseLines] = await Promise.all([
    context.config.labor.source === "per_kg" ? null : loadLaborFacts(context),
    loadExpenseLines(context),
  ]);
  const total = totalFact(facts);
  const workdays = startedWorkdays(context);
  const parts = expenseParts(context.config.expenses, expenseLines, {
    kg: total.kg,
    bales: total.bales,
    workdays,
    monthlyOperatingDays: context.config.schedule.monthlyOperatingDays,
  });
  const labor = laborCost(context, laborFacts, total.kg);
  const totals = computeTotals({ total, material, labor, parts, config: context.config });
  const model = { facts, material, laborFacts, expenseLines, workdays, totals };
  noteCosts(context, model);
  return model;
}

/** Cost and profit of one breakdown row: its own value and material, and a KG share of everything else. */
export function allocateRow(model: ProfitModel, context: ReportContext, fact: ProductionFact, laborOverride?: Amount) {
  const { totals, material } = model;
  const share = ratio(fact.kg, totals.kg) ?? ZERO;
  const raw = materialCost({ total: fact, material, config: context.config });
  const labor = orZero(totals.labor.direct).plus(orZero(totals.labor.indirect));
  const shared = totals.parts
    .reduce((sum, part) => sum.plus(orZero(part.amount)), orZero(totals.wasteCost))
    .times(share);
  const cost = raw === null ? null : raw.plus(shared).plus(laborOverride ?? labor.times(share));
  const value = fact.bales === 0 ? ZERO : fact.value;
  const profit = minus(value, cost);
  return { value, raw, cost, profit, margin: percentOf(profit, value), profitPerKg: ratio(profit, fact.kg) };
}

export interface OverviewProfit {
  value: Decimal;
  weightCost: Decimal;
  profit: Decimal;
}

/** The Overview's own Production Profit for the same period: catalogue production price, all KG at the cumulative rate. */
export async function loadOverviewProfit(context: ReportContext, model: ProfitModel): Promise<OverviewProfit> {
  const { basis, timing, includeWiperValue } = context.config.pricing;
  const same = basis === "production" && timing === "current" && !includeWiperValue;
  const facts = same
    ? model.facts
    : await loadProductionFacts({
        ...context,
        warnings: new Map(),
        config: {
          ...context.config,
          pricing: { ...context.config.pricing, basis: "production", timing: "current", includeWiperValue: false },
        },
      });
  const total = totalFact(facts);
  const value = orZero(total.value);
  const weightCost = calculateProductionWeightCost({
    producedWeightKg: total.kg,
    batchRateCost: orZero(model.material.ratePerKg),
  });
  const existing = calculateProductionProfit({ productionValue: value, weightCost });
  return { value, weightCost: dec(existing.weightCost), profit: dec(existing.profitValue) };
}
