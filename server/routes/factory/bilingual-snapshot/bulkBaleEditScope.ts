import type { FactoryBilingualSnapshotScope } from "../../../services/bilingual-snapshot/factoryBilingualSnapshotService";

/** Bulk edits that leave every name unchanged, and the body field that lists their bales. */
const BULK_BALE_EDIT_LISTS: Readonly<Record<string, "baleIds" | "ids" | undefined>> = {
  "/bales/bulk-assign-worker": "baleIds",
  "/bales/bulk-date": "ids",
};

/**
 * Bulk worker and date edits change neither a product nor a name, so they need
 * the same check as the single-bale edits: only the bales they list. `otherwise` is the scope of any other request.
 */
export function bulkBaleEditScope(
  requestPath: string,
  body: Partial<Record<"baleIds" | "ids", unknown>> | undefined,
  otherwise: FactoryBilingualSnapshotScope | null
): FactoryBilingualSnapshotScope | null {
  const listKey = BULK_BALE_EDIT_LISTS[requestPath.replace(/\/$/, "")];
  const listed = listKey ? body?.[listKey] : null;
  if (!Array.isArray(listed)) return otherwise;
  const baleIds = [...new Set(listed.map(Number))].filter((id) => Number.isSafeInteger(id) && id > 0);
  return baleIds.length > 0 ? { baleIds } : otherwise;
}
