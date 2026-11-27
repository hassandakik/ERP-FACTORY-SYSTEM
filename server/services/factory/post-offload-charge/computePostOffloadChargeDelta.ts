// Extracted from ./applyEdit.ts
import Decimal from "decimal.js";
import type { lockAndUpdatePostOffloadCharge } from "./lockAndUpdatePostOffloadCharge";
import type { computePostOffloadChargeNewCost } from "./computePostOffloadChargeNewCost";

export function computePostOffloadChargeDelta({
  oldCost,
  newCost,
}: Pick<Awaited<ReturnType<typeof lockAndUpdatePostOffloadCharge>>, "oldCost"> &
  Pick<Awaited<ReturnType<typeof computePostOffloadChargeNewCost>>, "newCost">) {
  // Exact delta
  const dOldTotal = new Decimal(String(oldCost.totalUsd));
  const dNewTotal = new Decimal(String(newCost.totalUsd));
  const dFullDelta = dNewTotal.minus(dOldTotal);
  return { dFullDelta };
}
