import { hasAnyOpenDialog, topOpenOverlay } from "./escape-overlays";
import { hasUnsavedEdits, REQUEST_LEAVE } from "./escape-guards";
import type { ErpHistoryMeta } from "./erp-navigation-history-meta";

type Action = () => void;
const layers = new Set<Action>();

export function registerBackLayer(close: Action) {
  layers.add(close);
  return () => {
    layers.delete(close);
  };
}

export function topBackLayer() {
  return Array.from(layers).at(-1);
}

// Radix and custom controls own their own cancellation rules. A browser Back
// event has already moved the history cursor, so dispatch Escape to the top
// visible overlay and return to the original entry before allowing it to close.
export function dismissTopOpenOverlay() {
  const overlay = topOpenOverlay();
  if (!overlay) return;
  const active = document.activeElement instanceof Element ? document.activeElement : null;
  const target = active && (active === overlay || overlay.contains(active)) ? active : overlay;
  const event = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
  if (!target.dispatchEvent(event) || event.defaultPrevented) return;

  // Synthetic keydown does not invoke the browser's native dialog/popover
  // default action. Reproduce that action only if the component did not cancel it.
  const supportsPopover =
    typeof CSS !== "undefined" && CSS.supports?.("selector(:popover-open)") === true;
  const popover = supportsPopover
    ? target.closest<HTMLElement>(":popover-open") ??
      overlay.closest<HTMLElement>(":popover-open") ??
      (overlay.matches(":popover-open") ? (overlay as HTMLElement) : null)
    : null;
  if (popover?.hidePopover) {
    popover.hidePopover();
    return;
  }

  const dialog =
    target.closest<HTMLDialogElement>("dialog[open]") ??
    overlay.closest<HTMLDialogElement>("dialog[open]") ??
    (overlay instanceof HTMLDialogElement ? overlay : null) ??
    Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).at(-1) ??
    null;
  if (dialog?.open) {
    if (typeof dialog.requestClose === "function") dialog.requestClose();
    else if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
    return;
  }

  // Custom overlays may opt into a deterministic fallback when they do not
  // implement a native Escape handler themselves.
  overlay.querySelector<HTMLElement>("[data-escape-close]")?.click();
}

export function backInterruption(canLeave: boolean): Action | undefined {
  if (hasAnyOpenDialog()) return dismissTopOpenOverlay;
  const layer = topBackLayer();
  if (layer) return layer;
  if (canLeave && hasUnsavedEdits()) return () => window.dispatchEvent(new Event(REQUEST_LEAVE));
}

function validDistance(distance: number) {
  return Number.isSafeInteger(distance) && distance !== 0 && Math.abs(distance) < window.history.length;
}

function traversalAction(destination: ErpHistoryMeta | null, distance: number) {
  // An entry from a previous company in this document is never a destination.
  if (!destination) return backInterruption(false) ?? (() => undefined);
  return distance > 0 ? backInterruption(true) : undefined;
}

// popstate arrives after the browser has moved the cursor. Keep the current
// React tree mounted while returning to its exact entry, then perform only
// the dismissal or prompt. No synthetic history entries are added.
export function createBackTraversal() {
  let current: ErpHistoryMeta | null = null;
  let returning: Action | undefined;

  function remember(meta: ErpHistoryMeta | null) {
    current = meta;
    returning = undefined;
  }

  function resume(event: PopStateEvent, destination: ErpHistoryMeta) {
    const action = returning;
    returning = undefined;
    if (destination.entryId !== current?.entryId) return false;
    event.stopImmediatePropagation();
    action?.();
    return true;
  }

  function intercept(event: PopStateEvent, destination: ErpHistoryMeta | null, approved: boolean, depth?: number) {
    if (!current?.scope || depth === undefined || approved) return false;
    if (returning && destination) return resume(event, destination);
    const distance = (current.depth ?? 0) - depth;
    if (!validDistance(distance)) return false;
    const action = traversalAction(destination, distance);
    if (!action) return false;
    event.stopImmediatePropagation();
    returning = action;
    window.history.go(distance);
    return true;
  }

  function guardHash(event: HashChangeEvent) {
    if (returning) event.stopImmediatePropagation();
  }

  return { remember, intercept, guardHash, pending: () => Boolean(returning) };
}

// A synchronous browser traversal can unmount the editor before popstate.
// Cancel while its guards are still registered. Other browsers retain the
// popstate recovery path, including non-cancelable history traversals.
export function listenForGuardedBack(canInterrupt: () => boolean) {
  const navigation = (
    window as Window & {
      navigation?: EventTarget & { currentEntry?: { index: number } };
    }
  ).navigation;
  function beforeBack(
    event: Event & {
      navigationType?: string;
      destination?: { sameDocument: boolean; index: number };
    }
  ) {
    if (event.navigationType !== "traverse" || !event.cancelable || event.defaultPrevented) return;
    const { destination } = event;
    if (!destination?.sameDocument || destination.index < 0) return;
    if (destination.index >= (navigation?.currentEntry?.index ?? -1) || !canInterrupt()) return;
    const action = backInterruption(true);
    if (!action) return;
    event.preventDefault();
    action();
  }
  navigation?.addEventListener("navigate", beforeBack);
  return () => navigation?.removeEventListener("navigate", beforeBack);
}
