import { freightSuppliers } from "../../../services/factory/freightSuppliers";

import { getOrCreateLedgerAccount } from "../../../services/factory/helpers/factoryRecordHelpers";

import { toMoney } from "../../../lib/money";

import type { prepareFactoryContainerUpdate } from "./updateInput";

type PrepareFactoryContainerUpdateResult = Awaited<ReturnType<typeof prepareFactoryContainerUpdate>>;

type Update = Extract<PrepareFactoryContainerUpdateResult, { updateData: unknown }>;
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
      return {
        message: "freightOwnAccountId is required when freightPaidBy is 'own'",
      };
    }
    updateData.freightSupplierId = null;
  } else {
    // Freight is owed to its own chosen payee, never to the goods supplier by fallback.
    if (!effectiveFreightSupplierId) {
      return {
        message: "Select the freight supplier before saving supplier-paid freight.",
      };
    }
    const [freightPayee] = await freightSuppliers(companyId, effectiveFreightSupplierId);
    if (!freightPayee) {
      return { message: "The selected freight supplier must belong to this company." };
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
