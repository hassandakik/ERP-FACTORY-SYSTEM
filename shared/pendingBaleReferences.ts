export const PENDING_BALE_LIMIT = 500;
export function pendingBaleReference(id: number): string {
  return "FIN" + String(id).padStart(6, "0");
}
export function pendingBaleId(reference: string): number | null {
  const normalized = reference.trim().toUpperCase();
  if (!/^FIN\d{6,}$/.test(normalized)) return null;
  const id = Number(normalized.slice(3));
  return Number.isSafeInteger(id) && id > 0 && pendingBaleReference(id) === normalized ? id : null;
}
