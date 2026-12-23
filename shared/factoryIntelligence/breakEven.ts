/** Break-even and price what-if arithmetic, shared by the server reports and the simulator in the browser. */
import Decimal from "decimal.js";

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const ZERO = new D(0);
type Num = Decimal.Value;
type Known = Num | null;
const factor = (percent: number) => new D(percent).div(100).plus(1);

export interface BreakEvenInput {
  fixedCost: Num;
  valuePerKg: Known;
  variablePerKg: Known;
  actualKg: Num;
  kgPerBale: Known;
}

/** Unrounded inputs the page needs to try scenarios without asking the server again. */
export interface BreakEvenPoint extends BreakEvenInput {
  fixedCost: number;
  valuePerKg: number | null;
  variablePerKg: number | null;
  actualKg: number;
  kgPerBale: number | null;
}

/** The same point with fixed cost, value and variable cost changed by a percentage. */
export function breakEvenScenario(
  point: BreakEvenPoint,
  change: { fixedPercent: number; valuePercent: number; variablePercent: number }
): BreakEvenResult {
  const moved = (value: Known, percent: number) => (value === null ? null : new D(value).times(factor(percent)));
  return breakEven({
    ...point,
    fixedCost: new D(point.fixedCost).times(factor(change.fixedPercent)),
    valuePerKg: moved(point.valuePerKg, change.valuePercent),
    variablePerKg: moved(point.variablePerKg, change.variablePercent),
  });
}

export interface BreakEvenResult {
  contributionPerKg: Decimal | null;
  /** null when it cannot be reached or an input is unknown; see `achievable`. */
  breakEvenKg: Decimal | null;
  breakEvenBales: Decimal | null;
  breakEvenValue: Decimal | null;
  remainingKg: Decimal | null;
  achievementPercent: Decimal | null;
  /** false = each KG adds nothing towards fixed cost; null = not enough data to say. */
  achievable: boolean | null;
}

export function breakEven(input: BreakEvenInput): BreakEvenResult {
  const none = {
    breakEvenKg: null,
    breakEvenBales: null,
    breakEvenValue: null,
    remainingKg: null,
    achievementPercent: null,
  };
  if (input.valuePerKg === null || input.variablePerKg === null)
    return { ...none, contributionPerKg: null, achievable: null };
  const contributionPerKg = new D(input.valuePerKg).minus(input.variablePerKg);
  if (contributionPerKg.lte(0)) return { ...none, contributionPerKg, achievable: false };
  const actual = new D(input.actualKg);
  const breakEvenKg = D.max(0, input.fixedCost).div(contributionPerKg);
  const kgPerBale = input.kgPerBale === null ? ZERO : new D(input.kgPerBale);
  return {
    contributionPerKg,
    breakEvenKg,
    breakEvenBales: kgPerBale.gt(0) ? breakEvenKg.div(kgPerBale).ceil() : null,
    breakEvenValue: breakEvenKg.times(input.valuePerKg),
    remainingKg: D.max(0, breakEvenKg.minus(actual)),
    achievementPercent: breakEvenKg.isZero() ? new D(100) : actual.div(breakEvenKg).times(100),
    achievable: true,
  };
}

export interface SimulatorRow {
  item: string;
  label: string;
  category: string;
  grade: string;
  destination: string;
  bales: number;
  kg: number;
  /** Average price per bale on the baseline; null when no price is recorded. */
  price: number | null;
}

export interface SimulatorBaseline {
  rows: SimulatorRow[];
  materialCost: number | null;
  laborCost: number;
  expenseCost: number;
  fixedCost: number;
  /** Baseline labor plus expenses that move with KG. */
  variableOther: number;
}

export const SIMULATOR_SCOPES = ["all", "item", "category", "grade", "destination"] as const;
export type SimulatorScope = (typeof SIMULATOR_SCOPES)[number];

export interface PriceChange {
  scope: SimulatorScope;
  key: string;
  percent: number;
  /** Added per bale after the percentage. */
  amount: number;
  quantityPercent: number;
}

export interface SimulatorInputs {
  changes: PriceChange[];
  materialPercent: number;
  laborPercent: number;
  expensePercent: number;
  /** Change of the currency customers pay in against USD; it moves every selling price. */
  fxPercent: number;
}

export const EMPTY_SIMULATION: SimulatorInputs = {
  changes: [],
  materialPercent: 0,
  laborPercent: 0,
  expensePercent: 0,
  fxPercent: 0,
};

export interface SimulatorTotals {
  value: Decimal;
  kg: Decimal;
  bales: Decimal;
  cost: Decimal | null;
  profit: Decimal | null;
  marginPercent: Decimal | null;
  profitPerKg: Decimal | null;
  breakEvenKg: Decimal | null;
  unpricedBales: number;
}

function applies(change: PriceChange, row: SimulatorRow): boolean {
  return change.scope === "all" || row[change.scope] === change.key;
}

/** The changes to apply, with an exchange-rate move as the last one on every price. */
export function priceChanges(inputs: Pick<SimulatorInputs, "changes" | "fxPercent">): PriceChange[] {
  if (inputs.fxPercent === 0) return inputs.changes;
  return [...inputs.changes, { scope: "all", key: "", percent: inputs.fxPercent, amount: 0, quantityPercent: 0 }];
}

/** Changes apply in the order listed, each to the result of the one before; a price never goes below zero. */
export function simulateRow(row: SimulatorRow, changes: readonly PriceChange[]) {
  let price = row.price === null ? null : new D(row.price);
  let quantity = new D(1);
  for (const change of changes) {
    if (!applies(change, row)) continue;
    if (price !== null) price = D.max(0, price.times(factor(change.percent)).plus(change.amount));
    quantity = quantity.times(D.max(0, factor(change.quantityPercent)));
  }
  const bales = quantity.times(row.bales);
  return { price, bales, kg: quantity.times(row.kg), value: price === null ? null : price.times(bales) };
}

const per = (value: Decimal | null, amount: Decimal) => (value === null || amount.isZero() ? null : value.div(amount));

/** Output and value of every row after the changes. */
function simulatedOutput(baseline: SimulatorBaseline, changes: readonly PriceChange[]) {
  const sum = { value: ZERO, kg: ZERO, baseKg: ZERO, pricedKg: ZERO, bales: ZERO, unpricedBales: 0 };
  for (const row of baseline.rows) {
    const result = simulateRow(row, changes);
    sum.baseKg = sum.baseKg.plus(row.kg);
    sum.kg = sum.kg.plus(result.kg);
    sum.bales = sum.bales.plus(result.bales);
    if (result.value === null) sum.unpricedBales += row.bales;
    else {
      sum.value = sum.value.plus(result.value);
      sum.pricedKg = sum.pricedKg.plus(result.kg);
    }
  }
  return sum;
}

function simulatedCost(baseline: SimulatorBaseline, inputs: SimulatorInputs, volume: Decimal) {
  const labor = new D(baseline.laborCost).times(factor(inputs.laborPercent));
  const operating = labor.plus(new D(baseline.expenseCost).times(factor(inputs.expensePercent)));
  // Labor and expenses move together here: the baseline split between fixed and variable is kept.
  const scale = per(operating, new D(baseline.laborCost).plus(baseline.expenseCost)) ?? new D(1);
  const fixed = new D(baseline.fixedCost).times(scale);
  const variableOther = new D(baseline.variableOther).times(scale).times(volume);
  if (baseline.materialCost === null) return { fixed, variable: null, cost: null };
  const material = new D(baseline.materialCost).times(factor(inputs.materialPercent)).times(volume);
  const variable = material.plus(variableOther);
  return { fixed, variable, cost: variable.plus(fixed) };
}

export function simulate(baseline: SimulatorBaseline, inputs: SimulatorInputs): SimulatorTotals {
  const { value, kg, baseKg, pricedKg, bales, unpricedBales } = simulatedOutput(baseline, priceChanges(inputs));
  const { fixed, variable, cost } = simulatedCost(baseline, inputs, per(kg, baseKg) ?? new D(1));
  const profit = cost === null ? null : value.minus(cost);
  const point = breakEven({
    fixedCost: fixed,
    valuePerKg: per(value, pricedKg),
    variablePerKg: per(variable, kg),
    actualKg: kg,
    kgPerBale: per(kg, bales),
  });
  return {
    value,
    kg,
    bales,
    cost,
    profit,
    marginPercent: per(profit, value)?.times(100) ?? null,
    profitPerKg: per(profit, kg),
    breakEvenKg: point.breakEvenKg,
    unpricedBales,
  };
}

/** The value, and the even price change, that would give the wanted margin at the simulated cost. */
export function targetMargin(totals: Pick<SimulatorTotals, "value" | "cost">, marginPercent: number) {
  if (totals.cost === null || marginPercent >= 100) return null;
  const value = totals.cost.div(new D(1).minus(new D(marginPercent).div(100)));
  return { value, changePercent: totals.value.isZero() ? null : value.div(totals.value).minus(1).times(100) };
}
