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
  'input:not([type="date"]):not([type="month"]), textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="spinbutton"], [role="combobox"]:not(button[aria-expanded="false"]), [role="grid"], [data-date-navigation-ignore]';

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

function selectTarget(element: Element | null): DateNavigationTarget | undefined {
  const candidates = visibleTargets();
  const focused = candidates.filter((target) => element && target.element.contains(element));
  if (focused.length === 1) return focused[0];
  if (focused.length > 1) return undefined;
  if (candidates.length === 1) return candidates[0];
  const primary = candidates.filter((target) => target.primary);
  return primary.length === 1 ? primary[0] : undefined;
}

function ignoresNavigationKey(event: KeyboardEvent): boolean {
  return (
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.repeat ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  );
}

export function dateNavigationKey(event: KeyboardEvent): DateDirection | "jump" | undefined {
  if (ignoresNavigationKey(event)) return undefined;
  if (event.key === "F2" && !event.shiftKey) return "jump";
  if ((event.key === "-" || event.key === "−" || event.code === "NumpadSubtract") && !event.shiftKey) return -1;
  if (event.key === "+" || event.key === "=" || event.code === "NumpadAdd") return 1;
  return undefined;
}

// Only native dates inside an active, registered browsing filter can own these keys.
function protectedInput(element: Element | null) {
  if (!(element instanceof HTMLInputElement) || !["date", "month"].includes(element.type)) return false;
  return (
    element.validity.badInput ||
    !visible(element) ||
    ![...targets].some((target) => target.element === element.closest('[data-browse-dates="true"]'))
  );
}

export function dateNavigationBlocked(event: KeyboardEvent): boolean {
  const element = event.target instanceof Element ? event.target : document.activeElement;
  return Boolean(
    protectedInput(element) ||
    protectedInput(document.activeElement) ||
    element?.closest(editableSelector) ||
    document.activeElement?.closest(editableSelector) ||
    event
      .composedPath()
      .some((node) => node instanceof Element && (protectedInput(node) || node.matches(editableSelector))) ||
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
