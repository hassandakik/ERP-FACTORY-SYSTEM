import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { returnAmounts, saleAmounts } from "./profitabilityMath";
import type { CompanyReportData, ReportLine, ReportPlace, ReportSales } from "./reportRow";

export interface RetailStockRow {
  variantId: number;
  locationId: number;
  quantity: string;
  averageCost: string;
  value: string;
}

export interface RetailMovement {
  id: number;
  variantId: number;
  locationId: number;
  type: string;
  day: string;
  afterPeriod: boolean;
  quantity: string;
  quantityAfter: string;
  /** Cost of one unit that the movement itself recorded, if it did. */
  unitCost: string | null;
  /** Cost of the whole movement, for goods that keep the cost of their sack. */
  totalCost: string | null;
  /** Shared by the two ends of one transfer. */
  transferKey: string | null;
  sale: { id: number; amount: string; voucherId: number | null; canceled: boolean } | null;
}

/** A refund of goods that did not go back on the shelf. */
export interface RetailRefund {
  id: number;
  saleId: number;
  variantId: number;
  locationId: number;
  day: string;
  quantity: string;
  amount: string;
}

export interface RetailPeriod {
  stock: readonly RetailStockRow[];
  /** Everything since the period began, oldest first. */
  movements: readonly RetailMovement[];
  refunds: readonly RetailRefund[];
  place(variantId: number, locationId: number): ReportPlace;
}

type Balance = { quantity: Decimal; value: Decimal; averageCost: Decimal };
/** `recost`: a change of the item's cost that no movement recorded. */
type Valued = { movement: RetailMovement; value: Decimal; costKnown: boolean; recost: Decimal };

const keyOf = (row: { variantId: number; locationId: number }) => `${row.variantId}:${row.locationId}`;
const cents = (value: Decimal) => value.toDecimalPlaces(2);

/** Signed like the quantity. */
function movedValue({ totalCost, unitCost }: RetailMovement, quantity: Decimal, averageCost: Decimal): Decimal {
  if (totalCost === null) return quantity.times(unitCost === null ? averageCost : toMoney(unitCost));
  const cost = toMoney(totalCost).abs();
  return quantity.isNegative() ? cost.negated() : cost;
}

/**
 * Walks back from today's stock. Each movement took its own recorded cost with
 * it; one that recorded none moved at the average cost the item had then. An
 * empty shelf is worth nothing, so whatever value is left there by the recorded
 * costs is a cost that was edited without a movement.
 */
export function rewindRetailStock(period: Pick<RetailPeriod, "stock" | "movements">) {
  const balances = new Map<string, Balance>(
    period.stock.map((row) => [
      keyOf(row),
      { quantity: toMoney(row.quantity), value: toMoney(row.value), averageCost: toMoney(row.averageCost) },
    ])
  );
  const valued: Valued[] = [];
  let brokenChains = 0;
  for (const movement of [...period.movements].reverse()) {
    const zero = new MoneyDecimal(0);
    const balance = balances.get(keyOf(movement)) ?? { quantity: zero, value: zero, averageCost: zero };
    if (!balance.quantity.eq(toMoney(movement.quantityAfter))) brokenChains += 1;
    const quantity = toMoney(movement.quantity);
    const value = movedValue(movement, quantity, balance.averageCost);
    const quantityBefore = balance.quantity.minus(quantity);
    const left = balance.value.minus(value);
    const recost = quantityBefore.isZero() ? left : new MoneyDecimal(0);
    const before = { quantity: quantityBefore, value: left.minus(recost) };
    const averageCost = before.quantity.gt(0) ? before.value.div(before.quantity) : balance.averageCost;
    balances.set(keyOf(movement), { ...before, averageCost });
    if (movement.afterPeriod) continue;
    valued.push({ movement, value, recost, costKnown: !value.isZero() || quantity.isZero() });
  }
  return { opening: balances, valued: valued.reverse(), brokenChains };
}

const OUT_CATEGORY: Record<string, string> = { sale: "sale", transfer_out: "transfer-out" };
const IN_CATEGORY: Record<string, string> = {
  ...{ receive: "purchase", import: "purchase", return: "customer-return", transfer_in: "transfer-in" },
  cancellation: "sale-cancelled",
};

function categoryOf(movement: RetailMovement, internal: boolean): string {
  if (internal) return toMoney(movement.quantity).isNegative() ? "internal-transfer-out" : "internal-transfer-in";
  const negative = toMoney(movement.quantity).isNegative();
  const named = (negative ? OUT_CATEGORY : IN_CATEGORY)[movement.type];
  return named ?? (negative ? "negative-adjustment" : "positive-adjustment");
}

/** A cancelled sale put its goods back and was never a sale. */
function salesOf({ movement, value }: Valued): ReportSales | null {
  if (!movement.sale || movement.sale.canceled) return null;
  const amounts = {
    quantity: toMoney(movement.quantity).abs(),
    amount: toMoney(movement.sale.amount),
    cost: value.abs(),
  };
  if (movement.type === "sale") return saleAmounts({ ...amounts, cost: cents(amounts.cost) });
  return movement.type === "return" ? returnAmounts({ ...amounts, cost: cents(amounts.cost) }) : null;
}

const saleDocument = (id: number): ReportLine["document"] => ({ kind: "retail-sale", id, label: `#${id}` });

function transfersInside(valued: readonly Valued[]): Set<string> {
  const ends = new Map<string, Decimal>();
  for (const { movement } of valued) {
    if (movement.transferKey === null) continue;
    const net = ends.get(movement.transferKey) ?? new MoneyDecimal(0);
    ends.set(movement.transferKey, net.plus(toMoney(movement.quantity)));
  }
  return new Set([...ends].filter(([, net]) => net.isZero()).map(([key]) => key));
}

function movementLines(period: RetailPeriod, entry: Valued, inside: ReadonlySet<string>): ReportLine[] {
  const { movement, value, recost } = entry;
  const quantity = toMoney(movement.quantity);
  const internal = movement.transferKey !== null && inside.has(movement.transferKey);
  const inward = !quantity.isNegative();
  const line: ReportLine = {
    place: period.place(movement.variantId, movement.locationId),
    direction: internal ? (inward ? "internalIn" : "internalOut") : inward ? "inwards" : "outwards",
    category: categoryOf(movement, internal),
    day: movement.day,
    sourceKey: `movement:${movement.id}`,
    voucherId: movement.sale?.voucherId ?? null,
    document: movement.sale ? saleDocument(movement.sale.id) : null,
    quantity: quantity.abs(),
    value: cents(value.abs()),
    sales: salesOf(entry),
  };
  if (cents(recost).isZero()) return [line];
  const change = { quantity: new MoneyDecimal(0), value: cents(recost), sales: null };
  const sourceKey = `movement:${movement.id}:cost`;
  return [line, { ...line, ...change, sourceKey, direction: "adjustments", category: "cost-change" }];
}

function refundLine(period: RetailPeriod, refund: RetailRefund): ReportLine {
  const zero = new MoneyDecimal(0);
  const amounts = { quantity: toMoney(refund.quantity), amount: toMoney(refund.amount), cost: zero };
  return {
    place: period.place(refund.variantId, refund.locationId),
    direction: "inwards",
    category: "refund-without-goods",
    day: refund.day,
    sourceKey: `refund:${refund.id}`,
    voucherId: null,
    document: saleDocument(refund.saleId),
    quantity: zero,
    value: zero,
    // The goods stayed out of stock, so their cost stays in the cost of sales.
    sales: { ...returnAmounts(amounts), missingCostLines: 0 },
  };
}

function openingEntries(period: RetailPeriod, balances: ReadonlyMap<string, Balance>): CompanyReportData["opening"] {
  return [...balances].flatMap(([key, balance]) => {
    const [variantId, locationId] = key.split(":").map(Number);
    const amount = { quantity: balance.quantity, value: cents(balance.value) };
    const empty = amount.quantity.isZero() && amount.value.isZero();
    return empty ? [] : [{ place: period.place(variantId, locationId), amount }];
  });
}

export function retailLines(period: RetailPeriod): Pick<CompanyReportData, "opening" | "lines"> & {
  brokenChains: number;
  withoutCost: number;
} {
  const { opening, valued, brokenChains } = rewindRetailStock(period);
  const inside = transfersInside(valued);
  return {
    opening: openingEntries(period, opening),
    lines: [
      ...valued.flatMap((entry) => movementLines(period, entry, inside)),
      ...period.refunds.map((refund) => refundLine(period, refund)),
    ],
    brokenChains,
    withoutCost: valued.filter((entry) => !entry.costKnown).length,
  };
}
