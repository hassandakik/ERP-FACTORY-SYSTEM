import { useCallback, useEffect, useRef } from "react";
import { goBackToPreviousErpLocation } from "@/lib/erp-navigation-history";

type EscapeHandler = () => void;
export type EscapePriority = "app" | "page" | "layer";
type RegisteredHandler = { callback: EscapeHandler; priority: EscapePriority; order: number };

const escapeHandlers: RegisteredHandler[] = [];
let nextOrder = 0;
let listenerAttached = false;

export function hasActiveEscapeHandler(): boolean {
  return escapeHandlers.length > 0;
}

/** Only visible open overlays should block navigation; mounted but closed portals do not. */
function hasAnyOpenDialog(): boolean {
  return !!document.querySelector(
    '[role="dialog"][data-state="open"], ' +
      '[role="alertdialog"][data-state="open"], ' +
      '[role="menu"][data-state="open"], ' +
      '[role="listbox"]:not([data-state="closed"]), ' +
      '[role="combobox"][aria-expanded="true"], ' +
      '[data-radix-popper-content-wrapper] [data-state="open"], ' +
      '[data-radix-select-viewport]:not([data-state="closed"]), ' +
      '[cmdk-dialog]:not([hidden])'
  );
}

function activeHandler(priority: EscapePriority): RegisteredHandler | undefined {
  return escapeHandlers
    .filter((handler) => handler.priority === priority)
    .sort((a, b) => b.order - a.order)[0];
}

function handleDocumentEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.isComposing) return;

  // The control that owns an open overlay must receive Escape first.
  if (hasAnyOpenDialog()) return;

  const layer = activeHandler("layer");
  // Inline detail panels must close before a route is left.
  if (layer) {
    event.preventDefault();
    event.stopImmediatePropagation();
    layer.callback();
    return;
  }

  // Never bypass the unsaved-edit confirmation with a direct history.back().
  // The app handler owns the guard/confirmation flow.
  const app = activeHandler("app");
  if (typeof window.__escBackGuard === "function" && window.__escBackGuard()) {
    if (!app) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    app.callback();
    return;
  }

  // Exact ERP history remains the canonical route-back behavior.
  if (goBackToPreviousErpLocation()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }

  const activeElement = document.activeElement as HTMLElement | null;
  if (
    activeElement &&
    (activeElement.tagName === "INPUT" ||
      activeElement.tagName === "TEXTAREA" ||
      activeElement.tagName === "SELECT" ||
      activeElement.isContentEditable)
  ) {
    activeElement.blur();
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }

  const fallback = activeHandler("page") ?? app;
  if (!fallback) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  fallback.callback();
}

function attachListener() {
  if (listenerAttached || typeof document === "undefined") return;
  document.addEventListener("keydown", handleDocumentEscape, { capture: true });
  listenerAttached = true;
}

function detachListenerWhenUnused() {
  if (!listenerAttached || escapeHandlers.length > 0 || typeof document === "undefined") return;
  document.removeEventListener("keydown", handleDocumentEscape, { capture: true });
  listenerAttached = false;
}

/**
 * Registers an Escape action with stable mount order, independent of callback
 * identity changes during rerenders. Use layer for inline detail views that
 * should close before navigating, and app for the root back fallback.
 */
export function useEscapeBack(
  onBack: (() => void) | null,
  options: { priority?: EscapePriority } = {}
) {
  const callbackRef = useRef(onBack);
  callbackRef.current = onBack;
  const priority = options.priority ?? "page";

  const stableHandler = useCallback(() => {
    callbackRef.current?.();
  }, []);

  useEffect(() => {
    if (!onBack) return;
    const registration: RegisteredHandler = {
      callback: stableHandler,
      priority,
      order: ++nextOrder,
    };
    escapeHandlers.push(registration);
    attachListener();
    return () => {
      const index = escapeHandlers.indexOf(registration);
      if (index >= 0) escapeHandlers.splice(index, 1);
      detachListenerWhenUnused();
    };
    // A new callback must not change priority; only enabled/disabled state does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(onBack), priority, stableHandler]);
}

export { hasAnyOpenDialog };
