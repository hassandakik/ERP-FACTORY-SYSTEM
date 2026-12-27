import { asRecord } from "@shared/typeGuards";
import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";
import { resolveStoredFxRate, UnresolvedExchangeRateError } from "../currencyConversion";
import type Decimal from "decimal.js";
import { toMoney } from "../../../lib/money";

// The handler checks the reason, amount and rate itself (parseMoneyInput).
const numeric = z.union([z.string(), z.number()]);
export const costEditInput = {
  params: z.strictObject({ entryId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    newAmount: numeric.optional(),
    reason: z.string().optional(),
    newCurrencyCode: z.string().nullable().optional(),
    newFxRate: numeric.nullable().optional(),
  }),
} satisfies RequestSchemas;

export function parseEntryMeta(metaJson: string | null): Record<string, unknown> {
  let meta: Record<string, unknown> = {};
  try {
    meta = asRecord(JSON.parse(metaJson || "{}")) ?? {};
  } catch {
    // Failure here is non-fatal and the surrounding flow continues deliberately.
  }
  return meta;
}

export function isDirectContainerChargeType(txType: string): boolean {
  return txType === "FREIGHT" || txType === "DUTY" || txType === "OTHER_CHARGE";
}

export function resolveEntryFx(requestFx: Decimal | null, entryCcy: string, storedFx: string | null): Decimal {
  let fx: Decimal;
  if (requestFx) {
    fx = requestFx; // fresh explicit request input — trust it even if it equals 1
  } else {
    // factory_daybook_entries has no fxRateConfirmed column yet, so this still relies on
    // the legacy value-based heuristic (rate>0 && rate!==1) as a stopgap — a genuine
    // confirmed 1.0 rate stored directly on a daybook entry would be misflagged here.
    const { fxRate: resolvedFx, looksSet } = resolveStoredFxRate(entryCcy, storedFx);
    if (!looksSet) throw new UnresolvedExchangeRateError(entryCcy);
    fx = toMoney(resolvedFx);
  }
  return fx;
}
