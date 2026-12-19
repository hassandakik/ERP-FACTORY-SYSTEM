import type { Decimal } from "decimal.js";
import { toMoney } from "../lib/money";
import { Phase9EventConflict } from "./cloudEventStore.mjs";
import { PHASE9_POS_NEGATIVE_CONFLICT } from "./posSaleEnvelope.mjs";

export function validateAvailability(needed: Map<number, Decimal>, onHand: Map<number, string>) {
  for (const [stockItemId, quantity] of needed) {
    const available = toMoney(onHand.get(stockItemId) ?? "0");
    if (available.minus(quantity).isNegative()) {
      throw new Phase9EventConflict(PHASE9_POS_NEGATIVE_CONFLICT, {
        stockItemId,
        available: available.toFixed(),
        requested: quantity.toFixed(),
      });
    }
  }
}
