const openOverlays = [
  '[data-pos-product-search="true"] input:focus',
  "dialog[open]",
  '[role="dialog"]:not([data-state="closed"])',
  '[role="alertdialog"]:not([data-state="closed"])',
  '[role="menu"]:not([data-state="closed"])',
  '[role="listbox"]:not([data-state="closed"])',
  '[role="combobox"][aria-expanded="true"]',
  '[aria-haspopup]:not([aria-haspopup="false"])[aria-expanded="true"]',
  '[data-radix-popper-content-wrapper] [data-state="open"]',
  '[data-radix-select-viewport]:not([data-state="closed"])',
  "[cmdk-dialog]",
  '[data-escape-overlay="open"]',
].join(",");

function visibleOverlay(element: Element) {
  // Desktop POS keeps the inventory list mounted beside the sale grid.
  // Only an active product search owns Escape to clear its query.
  if (element.matches('[data-pos-product-list="true"]')) return false;
  if (element.closest('[data-pos-product-search="true"]') && element instanceof HTMLInputElement) {
    return element === document.activeElement && Boolean(element.value);
  }
  if (element.closest('[hidden], [inert], [aria-hidden="true"], [data-state="closed"], dialog:not([open])'))
    return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
  }
  return true;
}

/** Returns the topmost visible control that currently owns Escape. */
export function topOpenOverlay(): Element | null {
  if (typeof document === "undefined") return null;
  const matches = new Set(Array.from(document.querySelectorAll(openOverlays)).filter(visibleOverlay));
  if (typeof CSS !== "undefined" && CSS.supports?.("selector(:popover-open)")) {
    for (const element of Array.from(document.querySelectorAll(":popover-open"))) {
      if (visibleOverlay(element)) matches.add(element);
    }
  }
  const ordered = Array.from(matches).sort((left, right) => {
    const relation = left.compareDocumentPosition(right);
    if (relation & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (relation & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
  return ordered.at(-1) ?? null;
}

/** Let the top control's own Escape handler run, including Radix portals and native dialogs. */
export function hasAnyOpenDialog(): boolean {
  return topOpenOverlay() !== null;
}

/** Escape keydowns the app never acts on, apart from held-key repeats. */
export function ignoredEscapeKey(event: KeyboardEvent) {
  return (
    event.key !== "Escape" ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  );
}

/** Also ignores the repeated keydowns of a held key, so one press cannot act twice. */
export function ignoredEscape(event: KeyboardEvent) {
  return event.repeat || ignoredEscapeKey(event);
}
