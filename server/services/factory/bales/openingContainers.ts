import type { DbTransaction } from "../../../db";
import { factoryContainers } from "@shared/schema";
import type Decimal from "decimal.js";

/** The OB- container that carries one row of opening stock. */
export async function insertOpeningContainerTx({
  supplierId,
  notes,
  row,
  companyId,
  containerNumber,
  kgVal,
  rateVal,
  currency,
  fxRate,
  costPerKgUsd,
}: {
  supplierId: number;
  notes: unknown;
  row: DbTransaction;
  companyId: number;
  containerNumber: string;
  kgVal: Decimal;
  rateVal: Decimal;
  currency: string;
  fxRate: Decimal;
  costPerKgUsd: Decimal;
}) {
  const [container] = await row
    .insert(factoryContainers)
    .values({
      companyId,
      containerNumber,
      supplierId,
      origin: "Opening Import",
      totalKg: String(kgVal),
      ratePerKg: String(rateVal),
      declaredKg: String(kgVal),
      actualReceivedKg: String(kgVal),
      finalPayableAmount: kgVal.times(rateVal).toFixed(),
      differenceKg: "0",
      currencyCode: currency,
      fxRateToUsd: String(fxRate),
      fxRateConfirmed: true,
      ratePerKgUsd: String(costPerKgUsd),
      finalPayableAmountUsd: kgVal.times(costPerKgUsd).toFixed(),
      notes: String(notes || "Opening stock import"),
      status: "OPENING_BALANCE",
    })
    .returning();
  return container;
}

export function nextOpeningNumber(existingOBs: { containerNumber: string }[]) {
  let nextNum = 1;
  for (const c of existingOBs) {
    const parts = c.containerNumber.split("-");
    const num = parseInt(parts[parts.length - 1]) || 0;
    if (num >= nextNum) nextNum = num + 1;
  }
  return nextNum;
}
