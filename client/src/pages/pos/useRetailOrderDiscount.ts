// Extracted from ./useRetailPOSLocalState.ts
import { useCallback, useMemo, useState } from "react";
import {
  EMPTY_RETAIL_ORDER_DISCOUNT,
  isRetailOrderDiscountReady,
  retailOrderDiscountPayload,
  type RetailOrderDiscountDraft,
} from "./retailOrderDiscount";

/**
 * The whole-sale discount draft, whether its editor is open, and the payload the
 * pricing preview, manager approval and sale endpoints must all receive.
 */
export function useRetailOrderDiscount() {
  const [draft, setDraft] = useState<RetailOrderDiscountDraft>(EMPTY_RETAIL_ORDER_DISCOUNT);
  const [open, setOpen] = useState(false);
  const reset = useCallback(() => {
    setDraft(EMPTY_RETAIL_ORDER_DISCOUNT);
    setOpen(false);
  }, []);
  return useMemo(
    () => ({
      draft,
      setDraft,
      open,
      setOpen,
      reset,
      payload: retailOrderDiscountPayload(draft),
      ready: isRetailOrderDiscountReady(draft),
    }),
    [draft, open, reset]
  );
}

export type RetailOrderDiscountState = ReturnType<typeof useRetailOrderDiscount>;
