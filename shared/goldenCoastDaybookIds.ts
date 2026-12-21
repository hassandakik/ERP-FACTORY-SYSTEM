// Separate from signed 32-bit database IDs and linked receipt IDs.
export const GC_OFFLOAD_VIEW_BASE = 2147483648;
export const GC_CHARGE_VIEW_BASE = 4294967296;
const MAX_DATABASE_ID = 2147483647;

export function gcOffloadIdFromView(id: number): number | null {
  const source = -id - GC_OFFLOAD_VIEW_BASE;
  return Number.isSafeInteger(source) && source > 0 && source <= MAX_DATABASE_ID ? source : null;
}

export function gcChargeIdFromView(id: number): number | null {
  const source = id - GC_CHARGE_VIEW_BASE;
  return Number.isSafeInteger(source) && source > 0 && source <= MAX_DATABASE_ID ? source : null;
}

export function daybookEntriesUrl(id: number): string {
  return gcChargeIdFromView(id) !== null ? `/api/offloads/${-id}` : `/api/vouchers/${id}/view-entries`;
}
