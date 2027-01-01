import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import type { FactoryState, FactoryTable } from "./factoryHistory";
import type { CompanyReportData, ReportLine, ReportPlace } from "./reportRow";

/** A lot kept by weight: raw material received, or a mix waiting to be pressed. */
export interface FactoryLot {
  received: Decimal;
  used: Decimal;
  costPerKg: Decimal | null;
}

export interface LotKind {
  key: "raw" | "mix";
  received: string;
  used: string;
  reverse: string;
  document: "raw-material" | "mix-batch";
  lot(state: FactoryState): FactoryLot;
  place(id: number, state: FactoryState): ReportPlace;
}

const zero = new MoneyDecimal(0);
const NO_LOT: FactoryLot = { received: zero, used: zero, costPerKg: null };

export const rawLot = (state: FactoryState): FactoryLot =>
  state.deleted_at === null
    ? {
        received: toMoney(state.received_kg),
        used: toMoney(state.used_kg),
        costPerKg: state.cost_per_kg_usd === null ? null : toMoney(state.cost_per_kg_usd),
      }
    : NO_LOT;

export const mixLot = (state: FactoryState): FactoryLot =>
  state.deleted_at === null && state.status !== "CLOSED"
    ? { received: toMoney(state.total_weight_kg), used: toMoney(state.used_kg), costPerKg: toMoney(state.cost_per_kg) }
    : NO_LOT;

/** A lot used beyond what was received is not negative stock: nothing of it is left. */
export function lotStock(lot: FactoryLot): { quantity: Decimal; value: Decimal } {
  const left = lot.received.minus(lot.used);
  if (!left.gt(0)) return { quantity: zero, value: zero };
  return { quantity: left, value: left.times(lot.costPerKg ?? 0).toDecimalPlaces(2) };
}

export const lotLacksCost = (lot: FactoryLot) => lotStock(lot).quantity.gt(0) && !lot.costPerKg?.gt(0);

type LotMove = Pick<ReportLine, "direction" | "category" | "quantity" | "value">;

function lotMoves(kind: LotKind, before: FactoryLot, after: FactoryLot): LotMove[] {
  const from = lotStock(before);
  const to = lotStock(after);
  const rate = after.costPerKg ?? before.costPerKg ?? zero;
  const moves: LotMove[] = [];
  const add = (direction: LotMove["direction"], category: string, quantity: Decimal) => {
    if (quantity.isZero()) return;
    moves.push({ direction, category, quantity, value: quantity.times(rate).toDecimalPlaces(2) });
  };
  const received = after.received.minus(before.received);
  const used = after.used.minus(before.used);
  if (after === NO_LOT) add("outwards", "removed", from.quantity);
  else {
    add(received.gt(0) ? "inwards" : "outwards", received.gt(0) ? kind.received : "removed", received.abs());
    add(used.gt(0) ? "outwards" : "inwards", used.gt(0) ? kind.used : kind.reverse, used.abs());
  }
  const net = (field: "quantity" | "value") =>
    moves.reduce<Decimal>((sum, move) => sum.plus(move[field].times(move.direction === "inwards" ? 1 : -1)), zero);
  // What is left is a change of cost, or the part of a lot used beyond what was received.
  const quantity = to.quantity.minus(from.quantity).minus(net("quantity"));
  const value = to.value.minus(from.value).minus(net("value"));
  if (!quantity.isZero() || !value.isZero()) {
    moves.push({ direction: "adjustments", category: "cost-change", quantity, value });
  }
  return moves;
}

export function factoryLotLines(kind: LotKind, table: FactoryTable): Pick<CompanyReportData, "opening" | "lines"> {
  const opening = [...table.opening].flatMap(([id, state]) => {
    const amount = lotStock(kind.lot(state));
    return amount.quantity.isZero() ? [] : [{ place: kind.place(id, state), amount }];
  });
  const lines = table.steps.flatMap((step, index) => {
    const state = step.after ?? step.before;
    if (!state) return [];
    const place = kind.place(
      step.recordId,
      table.closing.get(step.recordId) ?? table.opening.get(step.recordId) ?? state
    );
    const lots = [step.before, step.after].map((side) => (side ? kind.lot(side) : NO_LOT));
    return lotMoves(kind, lots[0], lots[1]).map((move): ReportLine => ({
      ...move,
      place,
      day: step.day,
      sourceKey: `${kind.key}:${step.recordId}:${index}:${move.category}`,
      voucherId: null,
      document: { kind: kind.document, id: step.recordId, label: place.code },
      sales: null,
    }));
  });
  return { opening, lines };
}
