// Extracted from ./replayHistoricalRawEvents.ts
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";

export type Event = {
  key: string;
  kind: "RECEIPT" | "ADD" | "DEDUCT" | "CONSUME";
  day: string;
  recordedAt: string;
  stableId: number;
  kg: string;
  usdRate: string | null;
  basis?: string | null;
};

type Stock = { kg: Decimal; value: Decimal; events: number };

export const ZERO = new MoneyDecimal(0);

export const money = (value: unknown): Decimal => toMoney(value as string | number | null | undefined);

export const cents = (value: Decimal): number => value.toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP).toNumber();

/** Pure date-ordered, deterministic supplier stock replay. Exported for focused tests. */
export function replayHistoricalRawEvents(events: readonly Event[]): {
  value: number;
  warnings: string[];
  states: Map<string, { kg: Decimal; value: Decimal }>;
} {
  const states = new Map<string, Stock>();
  const warnings = new Set<string>();
  const sorted = [...events].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.recordedAt.localeCompare(b.recordedAt) ||
      a.stableId - b.stableId ||
      a.kind.localeCompare(b.kind)
  );

  for (const event of sorted) {
    const state = states.get(event.key) ?? { kg: ZERO, value: ZERO, events: 0 };
    const kg = money(event.kg);
    if (kg.lt(0)) {
      warnings.add("HISTORICAL_RAW_NEGATIVE_MOVEMENT");
      continue;
    }
    const price = event.usdRate == null ? null : money(event.usdRate);
    if (event.kind === "RECEIPT") {
      if (!price || price.lte(0)) warnings.add("HISTORICAL_RAW_UNPRICED_RECEIPT");
      state.value = state.value.plus(kg.times(price ?? ZERO));
      state.kg = state.kg.plus(kg);
    } else if (event.kind === "ADD") {
      if (event.basis == null && price?.gt(0)) warnings.add("HISTORICAL_RAW_ADJUSTMENT_BASIS_MISSING");
      const effectivePrice =
        event.basis === "QUANTITY_ONLY"
          ? state.kg.gt(0)
            ? state.value.div(state.kg)
            : ZERO
          : (price ?? (state.kg.gt(0) ? state.value.div(state.kg) : ZERO));
      state.kg = state.kg.plus(kg);
      state.value = state.value.plus(kg.times(effectivePrice));
    } else {
      if (kg.gt(state.kg.plus("0.001"))) {
        warnings.add("HISTORICAL_RAW_CONSUMPTION_EXCEEDS_RECEIPTS");
      }
      const used = MoneyDecimal.min(kg, MoneyDecimal.max(state.kg, ZERO));
      const rate = state.kg.gt(0) ? state.value.div(state.kg) : ZERO;
      state.kg = MoneyDecimal.max(state.kg.minus(used), ZERO);
      state.value = MoneyDecimal.max(state.value.minus(used.times(rate)), ZERO);
    }
    state.events += 1;
    states.set(event.key, state);
  }
  // Match the raw-stock listing's per supplier/material-cent rounding.
  let total: Decimal = ZERO;
  for (const state of states.values()) total = total.plus(money(cents(state.value)));
  return { value: cents(total), warnings: [...warnings], states };
}

/**
 * Today's Raw Material value is each supplier's remaining kg at its current
 * locked rate (netPositionInventory.ts), with suppliers that have no locked
 * rate and unassigned containers at their remaining cost. The locked rate
 * moves only when a receipt is offloaded, so it is the rate on the selected
 * day whenever the supplier has no receipt recorded after the cutoff; then
 * the replayed kg is valued exactly as today. Otherwise the replay's moving
 * average (the same formula the locked rate follows) stands in, flagged.
 */
export function valueHistoricalRawStates(
  states: ReadonlyMap<string, { kg: Decimal; value: Decimal }>,
  lockedRates: ReadonlyMap<number, number>,
  suppliersReceivedLater: ReadonlySet<number>
): { value: number; rateUnversioned: boolean } {
  let total: Decimal = ZERO;
  let rateUnversioned = false;
  for (const [key, state] of states) {
    const supplierId = key.startsWith("s") ? Number(key.slice(1)) : null;
    const rate = supplierId != null ? lockedRates.get(supplierId) : undefined;
    let rowValue = state.value;
    if (supplierId != null && rate != null) {
      if (suppliersReceivedLater.has(supplierId)) rateUnversioned = true;
      else rowValue = money(state.kg.toFixed(3)).times(money(rate));
    }
    total = total.plus(rowValue.toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP));
  }
  return { value: cents(total), rateUnversioned };
}
