import { hasAnyOpenDialog } from "./escape-overlays";
import { hasUnsavedEdits } from "./escape-guards";
import type { DateDirection } from "./date-navigation";

interface DateNavigationTarget {
  element: HTMLElement;
  primary: boolean;
  onStep: (direction: DateDirection) => void;
  onOpenJump?: () => void;
}

const targets = new Set<DateNavigationTarget>();
const hiddenSelector = '[hidden], [inert], [aria-hidden="true"], [data-state="closed"]';
const editableSelector =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="spinbutton"], [role="combobox"], [role="grid"], [data-date-navigation-ignore]';

function visible(element: HTMLElement): boolean {
  if (!element.isConnected || element.closest(hiddenSelector)) return false;
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
  }
  return true;
}

function visibleTargets() {
  return [...targets].filter((target) => visible(target.element));
}

/** Legacy F2 must not open or broadcast while scoped controls own the page. */
export function hasScopedDateNavigation(): boolean {
  return visibleTargets().length > 0;
}

function selectTarget(element: Element | null): DateNavigationTarget | undefined {
  const candidates = visibleTargets();
  const focused = candidates.filter((target) => element && target.element.contains(element));
  if (focused.length === 1) return focused[0];
  if (focused.length > 1) return undefined;
  if (candidates.length === 1) return candidates[0];
  const primary = candidates.filter((target) => target.primary);
  return primary.length === 1 ? primary[0] : undefined;
}

export function dateNavigationKey(event: KeyboardEvent): DateDirection | "jump" | undefined {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.repeat ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return undefined;
  if (event.key === "F2" && !event.shiftKey) return "jump";
  if (event.key === "-" && !event.shiftKey) return -1;
  if (event.key === "+" || event.key === "=") return 1;
  return undefined;
}

export function dateNavigationBlocked(event: KeyboardEvent): boolean {
  const element = event.target instanceof Element ? event.target : document.activeElement;
  return Boolean(
    element?.closest(editableSelector) ||
    document.activeElement?.closest(editableSelector) ||
    event.composedPath().some((node) => node instanceof Element && node.matches(editableSelector)) ||
    hasAnyOpenDialog() ||
    hasUnsavedEdits()
  );
}

function handleKey(event: KeyboardEvent) {
  const action = dateNavigationKey(event);
  if (action === undefined || dateNavigationBlocked(event)) return;
  const element = event.target instanceof Element ? event.target : document.activeElement;
  const target = selectTarget(element);
  if (!target || (action === "jump" && !target.onOpenJump)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (action === "jump") target.onOpenJump?.();
  else target.onStep(action);
}

/** A single capture listener for all migrated controls. No listener after the last unmount. */
export function registerDateNavigation(target: DateNavigationTarget): () => void {
  if (targets.size === 0) window.addEventListener("keydown", handleKey, true);
  targets.add(target);
  return () => {
    targets.delete(target);
    if (targets.size === 0) window.removeEventListener("keydown", handleKey, true);
  };
}
