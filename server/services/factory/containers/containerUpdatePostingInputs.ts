/** Who pays a factory container's freight, and whether an edit changes its goods value. */
import { and, eq } from "drizzle-orm";
import { factoryContainers, factorySuppliers } from "@shared/schema";
import { db } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { toMoney } from "../../../lib/money";
import { getOrCreateLedgerAccount } from "../../../routes/factory/helpers/_helpers";

type Update = {
  companyId: number;
  existing: typeof factoryContainers.$inferSelect;
  updateData: Partial<typeof factoryContainers.$inferInsert>;
  b: Record<string, unknown>;
  int: (value: unknown) => number | null;
  dec: (value: unknown) => string | null;
};

function freightInputs({ existing, updateData }: Update) {
  // Resolve freight effective values — a partial PATCH may omit any freight
  // field, so we must fall back to the existing stored value rather than
  // treating an absent field as "zero" or "supplier".
  const effectiveFreight = updateData.freight !== undefined ? updateData.freight : existing.freight;
  const effectiveFreightPaidBy: string =
    typeof updateData.freightPaidBy === "string" ? updateData.freightPaidBy : existing.freightPaidBy || "supplier";
  const effectiveFreightOwnAccountId =
    updateData.freightOwnAccountId !== undefined ? updateData.freightOwnAccountId : existing.freightOwnAccountId;
  const effectiveFreightSupplierId =
    updateData.freightSupplierId !== undefined ? updateData.freightSupplierId : existing.freightSupplierId;
  const effectiveFreightAccountId =
    updateData.freightAccountId !== undefined ? updateData.freightAccountId : existing.freightAccountId;
  return {
    effectiveFreight,
    effectiveFreightPaidBy,
    effectiveFreightOwnAccountId,
    effectiveFreightSupplierId,
    effectiveFreightAccountId,
  };
}
export async function prepareFreightPayer(input: Update) {
  const { companyId, updateData } = input;
  const {
    effectiveFreight,
    effectiveFreightPaidBy,
    effectiveFreightOwnAccountId,
    effectiveFreightSupplierId,
    effectiveFreightAccountId,
  } = freightInputs(input);
  if (!effectiveFreightAccountId && toMoney(effectiveFreight).greaterThan(0)) {
    updateData.freightAccountId = await getOrCreateLedgerAccount(companyId, "FREIGHT", "Freight");
  }

  if (toMoney(effectiveFreight).lessThanOrEqualTo(0)) {
    // Rule A: no freight → clear both payer fields
    updateData.freightSupplierId = null;
    updateData.freightOwnAccountId = null;
  } else if (effectiveFreightPaidBy === "own") {
    // Rule B: own-account freight → require freightOwnAccountId, clear supplier link
    const ownAcctId = effectiveFreightOwnAccountId;
    if (!ownAcctId) {
      throw new HttpError(400, "freightOwnAccountId is required when freightPaidBy is 'own'");
    }
    updateData.freightSupplierId = null;
  } else {
    // Freight is owed to its own chosen payee, never to the goods supplier by fallback.
    if (!effectiveFreightSupplierId) {
      throw new HttpError(400, "Select the freight supplier before saving supplier-paid freight.");
    }
    const [freightPayee] = await db
      .select({ id: factorySuppliers.id })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.id, effectiveFreightSupplierId), eq(factorySuppliers.companyId, companyId)))
      .limit(1);
    if (!freightPayee) {
      throw new HttpError(400, "The selected freight supplier must belong to this company.");
    }
    updateData.freightOwnAccountId = null;
    updateData.freightSupplierId = effectiveFreightSupplierId;
  }
}
export function changesGoods(input: Update) {
  const { b, int, dec, existing } = input;
  return (
    (b.supplierId !== undefined && int(b.supplierId) !== existing.supplierId) ||
    (b.totalKg !== undefined && !toMoney(dec(b.totalKg)).eq(toMoney(existing.totalKg))) ||
    (b.ratePerKg !== undefined && !toMoney(dec(b.ratePerKg)).eq(toMoney(existing.ratePerKg))) ||
    changesCurrency(input)
  );
}
function changesCurrency({ b, dec, existing }: Update) {
  return (
    (b.currencyCode !== undefined &&
      String(b.currencyCode || "USD").toUpperCase() !== String(existing.currencyCode || "USD").toUpperCase()) ||
    (b.fxRateToUsd !== undefined && !toMoney(dec(b.fxRateToUsd)).eq(toMoney(existing.fxRateToUsd))) ||
    (b.fxRateSource !== undefined && String(b.fxRateSource || "auto") !== String(existing.fxRateSource || "auto"))
  );
}
