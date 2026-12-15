import type { PosAutoSaveState } from "../pos-components/posTypes";
import { draftSaveFields, draftItemFingerprint } from "../sale/posDraftDisplay";

/** A rejected currency quote does not submit or overwrite a draft. */
export function prepareAutoSave(s: PosAutoSaveState) {
  const validItems = s.rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
  if (validItems.length === 0) return null;
  let fields: ReturnType<typeof draftSaveFields>;
  try {
    fields = draftSaveFields(s.draftCurrency);
  } catch {
    return null;
  }
  const fingerprint = JSON.stringify({
    ...fields,
    items: draftItemFingerprint(validItems, s.draftCurrency),
    notes: s.notes,
    isCreditSale: s.isCreditSale,
    paymentAccountType: s.paymentAccountType,
    paymentAccountId: s.paymentAccountId,
    selectedCustomerId: s.selectedCustomerId,
  });
  return { validItems, fields, fingerprint };
}

/** Partial lines are deliberately omitted by autosave. They still need a leave prompt. */
export function hasUnsavedSale(state: PosAutoSaveState, savedFingerprint: string): boolean {
  const started = state.rows.filter((row) => row.stockItemId || row.itemName || row.quantity || row.rate);
  if (!started.length && !state.notes.trim()) return false;
  const prepared = prepareAutoSave(state);
  return !prepared || started.length !== prepared.validItems.length || prepared.fingerprint !== savedFingerprint;
}
