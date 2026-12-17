/**
 * Marks the workspace scroll container (#main-content) while a sticky voucher Save bar is
 * mounted, so the mobile stylesheets can reserve scroll padding for the bar without `:has()`
 * (Firefox 110-120 is inside the supported browser baseline). Used as a React 19 callback ref;
 * the count keeps the marker while either the desktop or the phone bar is still mounted.
 */
export function markVoucherStickyScrollContainer(node: HTMLElement | null): (() => void) | undefined {
  const container = node?.closest<HTMLElement>("#main-content");
  if (!container) return undefined;
  container.dataset.voucherStickyActionsPresent = String(
    Number(container.dataset.voucherStickyActionsPresent ?? "0") + 1
  );
  return () => {
    const remaining = Number(container.dataset.voucherStickyActionsPresent ?? "1") - 1;
    if (remaining > 0) container.dataset.voucherStickyActionsPresent = String(remaining);
    else delete container.dataset.voucherStickyActionsPresent;
  };
}

/** Props for a sticky voucher Save bar: the selector marker and the scroll-container ref. */
export const voucherStickyActionsProps = {
  "data-voucher-sticky-actions": "",
  ref: markVoucherStickyScrollContainer,
} as const;
