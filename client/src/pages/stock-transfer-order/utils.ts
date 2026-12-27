/**
 * Pure helpers and lookup tables for the StockTransferOrder page.
 *
 * Extracted from StockTransferOrder.tsx during the Phase 4 god-file split.
 */

export const STORAGE_KEY = "stockTransferOrder_selectedLocations";

export const SESSION_STATE_KEY = "stockTransferOrder_session_state";

export const DRAFT_KEY = "stockTransferOrder_autosave_draft";

export function stockTransferDraftKey(companyId: number | null | undefined, voucherId: number | null = null) {
  return companyId ? `${DRAFT_KEY}:${companyId}:${voucherId ?? "new"}` : null;
}

export function hasRestorableStockTransferDraft(raw: string | null) {
  if (!raw) return false;
  try {
    const draft = JSON.parse(raw) as { orderItems?: unknown[]; charges?: unknown[] } | null;
    return !!(draft?.orderItems?.length || draft?.charges?.length);
  } catch {
    // Keep the restore/discard choice for corrupt drafts; never silently overwrite one.
    return true;
  }
}
