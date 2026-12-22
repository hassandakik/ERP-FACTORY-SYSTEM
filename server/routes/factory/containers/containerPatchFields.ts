import type { factoryContainers } from "@shared/schema";
export type ContainerPatch = Partial<typeof factoryContainers.$inferInsert> & { updatedAt: Date };
type Fields = Record<string, unknown>;
// Helper: coerce empty-string / undefined to null for numeric/integer columns
export const dec = (v: unknown) => (v === "" || v === undefined || v === null ? null : String(v));
export const int = (v: unknown) => {
  if (v === "" || v === undefined || v === null) return null;
  const n = parseInt(String(v), 10);
  return isNaN(n) ? null : n;
};
const str = (v: unknown) => (v === "" || v === undefined || v === null ? null : String(v));

export function readContainerPatch(b: Fields): ContainerPatch {
  // Build a strict whitelist — only valid factoryContainers columns
  const updateData: Partial<typeof factoryContainers.$inferInsert> & { updatedAt: Date } = {
    updatedAt: new Date(),
  };

  readGoods(b, updateData);
  readCurrencyAndStatus(b, updateData);
  readFreight(b, updateData);
  readOtherCharges(b, updateData);
  readCommission(b, updateData);
  readDutyAndTracking(b, updateData);
  return updateData;
}
function readGoods(b: Fields, updateData: ContainerPatch) {
  if (b.containerNumber !== undefined) updateData.containerNumber = String(b.containerNumber || "");
  if (b.supplierId !== undefined) updateData.supplierId = int(b.supplierId);
  if (b.origin !== undefined) updateData.origin = str(b.origin);
  if (b.totalKg !== undefined) updateData.totalKg = dec(b.totalKg);
  if (b.ratePerKg !== undefined) updateData.ratePerKg = dec(b.ratePerKg);
  if (b.arrivalDate !== undefined) updateData.arrivalDate = str(b.arrivalDate);
  if (b.destination !== undefined) updateData.destination = str(b.destination);
  if (b.notes !== undefined) updateData.notes = str(b.notes);
}
function readCurrencyAndStatus(b: Fields, updateData: ContainerPatch) {
  if (b.status !== undefined) updateData.status = String(b.status || "PENDING");
  if (b.currencyCode !== undefined) updateData.currencyCode = String(b.currencyCode || "USD");
  if (b.fxRateSource !== undefined) updateData.fxRateSource = String(b.fxRateSource || "auto");
  if (b.fxRateToUsd !== undefined) {
    const fx = dec(b.fxRateToUsd);
    // fx_rate_to_usd is NOT NULL — a blank payload cannot be stored
    if (fx !== null) updateData.fxRateToUsd = fx;
  }
}
function readFreight(b: Fields, updateData: ContainerPatch) {
  // Freight
  if (b.freight !== undefined) updateData.freight = dec(b.freight) ?? "0";
  if (b.freightCurrencyCode !== undefined) updateData.freightCurrencyCode = str(b.freightCurrencyCode);
  if (b.freightAccountId !== undefined) updateData.freightAccountId = int(b.freightAccountId);
  if (b.freightSupplierId !== undefined) updateData.freightSupplierId = int(b.freightSupplierId);
  if (b.freightPaidBy !== undefined) updateData.freightPaidBy = String(b.freightPaidBy || "supplier");
  if (b.freightOwnAccountId !== undefined)
    updateData.freightOwnAccountId = b.freightOwnAccountId === null ? null : int(b.freightOwnAccountId);
}
function readOtherCharges(b: Fields, updateData: ContainerPatch) {
  // Other charges
  if (b.otherCharges !== undefined) updateData.otherCharges = dec(b.otherCharges) ?? "0";
  if (b.otherChargesCurrencyCode !== undefined) updateData.otherChargesCurrencyCode = str(b.otherChargesCurrencyCode);
  if (b.otherChargesAccountId !== undefined) updateData.otherChargesAccountId = int(b.otherChargesAccountId);
  if (b.otherChargesSupplierId !== undefined) updateData.otherChargesSupplierId = int(b.otherChargesSupplierId);
}
function readCommission(b: Fields, updateData: ContainerPatch) {
  if (b.commissionAmount !== undefined) updateData.commissionAmount = dec(b.commissionAmount) ?? "0";
  if (b.commissionCurrencyCode !== undefined) updateData.commissionCurrencyCode = str(b.commissionCurrencyCode);
  if (b.commissionAccountId !== undefined) updateData.commissionAccountId = int(b.commissionAccountId);
  if (b.commissionSupplierId !== undefined) updateData.commissionSupplierId = int(b.commissionSupplierId);
  if (b.commissionNotes !== undefined) updateData.commissionNotes = str(b.commissionNotes);
}
function readDutyAndTracking(b: Fields, updateData: ContainerPatch) {
  // Duty
  if (b.dutyAmount !== undefined) updateData.dutyAmount = dec(b.dutyAmount);
  if (b.dutyAccountId !== undefined) updateData.dutyAccountId = int(b.dutyAccountId);
  if (b.dutyStatus !== undefined) updateData.dutyStatus = String(b.dutyStatus || "NONE");
  if (b.dutyNotes !== undefined) updateData.dutyNotes = str(b.dutyNotes);
  // OTW shared state (visible to all users)
  if (b.otwNote !== undefined) updateData.otwNote = str(b.otwNote);
  if (b.otwDocsReceived !== undefined) updateData.otwDocsReceived = Boolean(b.otwDocsReceived);
}
