import { useCallback, useEffect, useRef } from "react";
import { canGoBackToPreviousErpLocation, goBackToPreviousErpLocation, hasScopedWorkspaceHistory } from "@/lib/erp-navigation-history";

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
      "[cmdk-dialog]:not([hidden])"
  );
}

function activeHandler(priority: EscapePriority): RegisteredHandler | undefined {
  return escapeHandlers.filter((handler) => handler.priority === priority).sort((a, b) => b.order - a.order)[0];
}

function consumeEscape(event: KeyboardEvent, callback?: EscapeHandler): true {
  event.preventDefault();
  event.stopImmediatePropagation();
  callback?.();
  return true;
}

function isIgnoredEscape(event: KeyboardEvent): boolean {
  return event.key !== "Escape" || event.defaultPrevented || event.repeat || event.isComposing;
}

function focusedEditableElement(): HTMLElement | null {
  const activeElement = document.activeElement as HTMLElement | null;
  if (!activeElement) return null;
  const editableTag = ["INPUT", "TEXTAREA", "SELECT"].includes(activeElement.tagName);
  return editableTag || activeElement.isContentEditable ? activeElement : null;
}

function isBackGuardActive(): boolean {
  return typeof window.__escBackGuard === "function" && window.__escBackGuard();
}

/** Returns true when the event has been fully resolved by a layer or guard step. */
function resolveLayerOrGuard(event: KeyboardEvent, app: RegisteredHandler | undefined): boolean {
  // Inline detail panels must close before a route is left.
  const layer = activeHandler("layer");
  if (layer) return consumeEscape(event, layer.callback);
  // Never bypass the unsaved-edit confirmation with a direct history.back().
  // The app handler owns the guard/confirmation flow.
  // A direct entry or scope boundary has no destination. Never invoke a
  // page fallback (or offer to discard edits) when Escape cannot go back.
  if (hasScopedWorkspaceHistory() && !canGoBackToPreviousErpLocation()) {
    focusedEditableElement()?.blur();
    return consumeEscape(event);
  }
  if (!isBackGuardActive()) return false;
  if (app) consumeEscape(event, app.callback);
  return true;
}

function handleDocumentEscape(event: KeyboardEvent) {
  // The control that owns an open overlay must receive Escape first.
  if (isIgnoredEscape(event) || hasAnyOpenDialog()) return;

  const app = activeHandler("app");
  if (resolveLayerOrGuard(event, app)) return;

  // Exact ERP history remains the canonical route-back behavior.
  if (goBackToPreviousErpLocation()) {
    consumeEscape(event);
    return;
  }

  const editable = focusedEditableElement();
  if (editable) {
    editable.blur();
    consumeEscape(event);
    return;
  }

  const fallback = activeHandler("page") ?? app;
  if (fallback) consumeEscape(event, fallback.callback);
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
export function useEscapeBack(onBack: (() => void) | null, options: { priority?: EscapePriority } = {}) {
  const callbackRef = useRef(onBack);
  callbackRef.current = onBack;
  const priority = options.priority ?? "page";
  // A new callback must not change priority or mount order; only the
  // enabled/disabled state does, so the effect keys on this boolean.
  const enabled = Boolean(onBack);

  const stableHandler = useCallback(() => {
    callbackRef.current?.();
  }, []);

  useEffect(() => {
    if (!enabled) return;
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
  }, [enabled, priority, stableHandler]);
}

export { hasAnyOpenDialog };
