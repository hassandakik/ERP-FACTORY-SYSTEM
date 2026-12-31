import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { INVOICED_ORDER_STATUSES } from "../../accounting/perpetualInventory/factoryValuation";
import type { FactoryState } from "./factoryHistory";

const INVOICED = new Set<string | null>(INVOICED_ORDER_STATUSES);
const HELD = new Set<string | null>(["PENDING_PRESSING", "RESERVED_FOR_ORDER", "RESERVED_FOR_DISPATCH", "LOST"]);

export const isInvoiced = (order: FactoryState) => order.deleted_at === null && INVOICED.has(order.status);
const isOpen = (order: FactoryState) =>
  order.deleted_at === null && !INVOICED.has(order.status) && order.status !== "CANCELLED";

export interface BaleSale {
  orderId: number;
  price: Decimal;
}

export interface BaleSnapshot {
  bales: ReadonlyMap<number, FactoryState>;
  isStock(baleId: number): boolean;
  /** The invoiced order the bale is on, if any. */
  sale(baleId: number): BaleSale | null;
}

type OrderLine = { orderId: number; price: Decimal; order: FactoryState };

/**
 * Which bales the factory owns and which it has invoiced, by the rules of the
 * factory's own valuation (`factoryStockValuation`): a bale on an unfinished
 * order is still stock, whatever its status, and an invoiced one is not.
 */
export function baleSnapshot(
  bales: ReadonlyMap<number, FactoryState>,
  lines: ReadonlyMap<number, FactoryState>,
  orders: ReadonlyMap<number, FactoryState>
): BaleSnapshot {
  const byBale = new Map<number, OrderLine[]>();
  for (const line of lines.values()) {
    const orderId = Number(line.order_id);
    const order = orders.get(orderId);
    if (!order) continue;
    const baleId = Number(line.bale_id);
    byBale.set(baleId, [...(byBale.get(baleId) ?? []), { orderId, price: toMoney(line.price_used), order }]);
  }
  const invoiced = (baleId: number) => byBale.get(baleId)?.filter((line) => isInvoiced(line.order)) ?? [];
  return {
    bales,
    isStock(baleId) {
      const bale = bales.get(baleId);
      if (!bale || bale.deleted_at !== null) return false;
      if (bale.status === "IN_STOCK") return invoiced(baleId).length === 0;
      if (bale.status === "SOLD") return (byBale.get(baleId) ?? []).some((line) => isOpen(line.order));
      return HELD.has(bale.status);
    },
    sale(baleId) {
      const latest = invoiced(baleId).sort((a, b) => b.orderId - a.orderId)[0];
      return latest ? { orderId: latest.orderId, price: latest.price } : null;
    },
  };
}

/** Bale costs are kept to seven decimals; the report counts each bale in whole cents. */
export const baleCost = (bale: FactoryState | undefined) => toMoney(bale?.total_cost).toDecimalPlaces(2);

export function snapshotCost(snapshot: BaleSnapshot): { bales: number; cost: Decimal; withoutCost: number } {
  let cost: Decimal = new MoneyDecimal(0);
  let bales = 0;
  let withoutCost = 0;
  for (const [id, bale] of snapshot.bales) {
    if (!snapshot.isStock(id)) continue;
    bales += 1;
    cost = cost.plus(baleCost(bale));
    if (baleCost(bale).isZero()) withoutCost += 1;
  }
  return { bales, cost, withoutCost };
}
