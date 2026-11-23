// Extracted from ./applyEdit.ts
import Decimal from "decimal.js";
import type { applyPostOffloadChargeEditStep1 } from "./applyPostOffloadChargeEditStep1";
import type { applyPostOffloadChargeEditStep2 } from "./applyPostOffloadChargeEditStep2";

export function applyPostOffloadChargeEditStep3({
  oldCost,
  newCost,
}: Pick<Awaited<ReturnType<typeof applyPostOffloadChargeEditStep1>>, "oldCost"> &
  Pick<Awaited<ReturnType<typeof applyPostOffloadChargeEditStep2>>, "newCost">) {
  // Exact delta
  const dOldTotal = new Decimal(String(oldCost.totalUsd));
  const dNewTotal = new Decimal(String(newCost.totalUsd));
  const dFullDelta = dNewTotal.minus(dOldTotal);
  return { dFullDelta };
}
