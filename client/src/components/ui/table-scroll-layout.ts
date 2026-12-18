export type TableScrollMode = "capped" | "parent" | "page";

const OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [data-slot="sheet-content"]';

function isVerticalScroller(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return (
    style.overflowY === "auto" ||
    style.overflowY === "scroll" ||
    style.overflow === "auto" ||
    style.overflow === "scroll"
  );
}

function isConstrainedScroller(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return (
    isVerticalScroller(element) &&
    ((style.maxHeight !== "" && style.maxHeight !== "none") ||
      (element.clientHeight > 0 && element.scrollHeight > element.clientHeight))
  );
}

/** Keep explicit scrolling contracts for virtualized lists. Ordinary tables use the nearest
 * existing scroll owner; a scrollable dialog already has a height budget and needs no nested cap. */
export function resolveTableScrollMode(
  wrapper: HTMLElement | null,
  callerScroll: boolean,
  unclipped: boolean,
  phoneSheet: boolean
): TableScrollMode {
  if (!wrapper || unclipped || callerScroll) return "capped";
  const overlay = wrapper.closest<HTMLElement>(OVERLAY_SELECTOR);
  const workspace = wrapper.closest<HTMLElement>("#main-content");
  for (let ancestor = wrapper.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor === workspace) break;
    if (ancestor === overlay) return phoneSheet || isVerticalScroller(ancestor) ? "parent" : "capped";
    if (isConstrainedScroller(ancestor)) return "parent";
  }
  return workspace && !overlay ? "page" : "capped";
}
