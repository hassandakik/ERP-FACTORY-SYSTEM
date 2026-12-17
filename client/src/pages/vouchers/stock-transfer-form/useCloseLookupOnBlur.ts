import { useUnmountSafeTimeout } from "@/hooks/use-unmount-safe-timeout";
import type { StockTransferFormModel } from "./useStockTransferFormModel";

/**
 * Blur handler for a desktop lookup cell: after `delayMs` it runs `close`, unless
 * focus has moved to another lookup cell meanwhile. A pending close is cancelled
 * when the cell unmounts, so it never updates a form that is already gone.
 */
export function useCloseLookupOnBlur(
  model: Pick<StockTransferFormModel, "transferFocusIdRef">,
  delayMs: number,
  close: () => void
) {
  const afterDelay = useUnmountSafeTimeout();
  return () => {
    const focusId = model.transferFocusIdRef.current;
    afterDelay(() => {
      if (model.transferFocusIdRef.current === focusId) close();
    }, delayMs);
  };
}
