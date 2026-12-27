import { posText } from "@/i18n/catalog/pos";
/**
 * Read calls used by the ERP POS sale screen (client/src/pages/pos/POS.tsx).
 * They keep the exact request and error handling the screen used inline (plain
 * `fetch` with the session cookie); moving them onto the shared `apiGet`
 * pipeline is a separate change because that pipeline adds headers and throws on 401.
 */

export interface GoldenCoastPosReadinessBody {
  isGoldenCoast: boolean;
  canPost?: boolean;
  blockers?: string[];
  costLotCount?: number;
  parentCompanyId?: number | null;
}

/**
 * Whether the active Supplier Partner posts POS sales through Golden Coast phase 6.
 * Non-Golden-Coast Supplier Partners are expected to receive the configured 409
 * response from this probe; that is a normal negative result so their legacy POS
 * flow remains unchanged.
 */
export async function fetchGoldenCoastPosReadiness(): Promise<GoldenCoastPosReadinessBody> {
  const res = await fetch("/api/sp/golden-coast/phase6/pos-sale/readiness", {
    credentials: "include",
  });
  const body = await res.json().catch(() => null);
  if (res.status === 409 && body?.code === "GC_PHASE6_NOT_CONFIGURED") {
    return { isGoldenCoast: false };
  }
  if (!res.ok) {
    throw new Error(body?.message || posText("pos.goldenCoastReadinessCheckFailed"));
  }
  return { ...body, isGoldenCoast: true };
}

/** The active Supplier Partner's stock movements. */
export async function fetchSpStockMovements<T>(): Promise<T[]> {
  const res = await fetch("/api/sp/stock", { credentials: "include" });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || posText("pos.supplierPartnerStockFailed"));
  }
  return res.json();
}

/** The last USD price each item sold at in a shop; empty when the read fails. */
export async function fetchPosLastSoldPrices(locationId: number): Promise<Record<number, string>> {
  const res = await fetch(`/api/pos/last-sold-prices?locationId=${locationId}`, { credentials: "include" });
  if (!res.ok) return {};
  return res.json();
}

/** The cashier's open shift in a shop, or null when there is none (or the read fails). */
export async function fetchCurrentPosShift<T>(locationId: number): Promise<T | null> {
  const res = await fetch(`/api/pos/shifts/current?locationId=${locationId}`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}

/** One saved POS draft with its lines. */
export async function fetchPosDraft<T>(draftId: number): Promise<T> {
  const res = await fetch(`/api/pos/drafts/${draftId}`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to load draft");
  return (await res.json()) as T;
}
