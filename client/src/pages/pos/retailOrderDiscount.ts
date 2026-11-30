import type { CartRequestOrderDiscount } from "./retailWave2Api";

export interface RetailOrderDiscountDraft {
  type: "none" | "percent" | "fixed";
  value: number;
  reason: string;
}

export const EMPTY_RETAIL_ORDER_DISCOUNT: RetailOrderDiscountDraft = { type: "none", value: 0, reason: "" };

/** The existing pricing, approval and sale endpoints must receive the same discount. */
export function retailOrderDiscountPayload(draft: RetailOrderDiscountDraft): CartRequestOrderDiscount | null {
  if (draft.type === "none") return null;
  return { type: draft.type, value: draft.value, reason: draft.reason.trim() || null };
}

export function isRetailOrderDiscountReady(draft: RetailOrderDiscountDraft): boolean {
  if (draft.type === "none") return true;
  return (
    Number.isFinite(draft.value) &&
    draft.value > 0 &&
    (draft.type !== "percent" || draft.value <= 100) &&
    draft.reason.trim().length > 0 &&
    draft.reason.trim().length <= 500
  );
}
