import { useCallback, useRef } from "react";

const activeBars = new WeakMap<Element, number>();

/** Reserve scroll space only while a sticky bar is mounted in this workspace. */
export function useVoucherActionPadding() {
  const workspace = useRef<Element | null>(null);
  return useCallback((bar: HTMLDivElement | null) => {
    const previous = workspace.current;
    const next = bar?.closest("#main-content") ?? null;
    if (previous === next) return;
    if (previous) {
      const remaining = (activeBars.get(previous) ?? 1) - 1;
      if (remaining) activeBars.set(previous, remaining);
      else {
        activeBars.delete(previous);
        previous.removeAttribute("data-voucher-actions-active");
      }
    }
    workspace.current = next;
    if (next) {
      activeBars.set(next, (activeBars.get(next) ?? 0) + 1);
      next.setAttribute("data-voucher-actions-active", "");
    }
  }, []);
}
