// Extracted from ./useGlobalScrollKeys.ts
export type ScrollAxis = "x" | "y";

// Note: "row", "gridcell", "columnheader" are intentionally excluded —
// the app's tables are passive (no interactive grid navigation), so
// clicking a table row must not block global page scroll.
const ARROW_KEY_WIDGET_ROLES = [
  "listbox",
  "option",
  "combobox",
  "menu",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "slider",
  "spinbutton",
  "treeitem",
  "tree",
];

// Returns true when the event target is an element that owns arrow-key
// behavior: text inputs, selects, contentEditable nodes, and ARIA widgets
// such as listboxes, menus, sliders, and comboboxes.
export function isEditableTarget(el: HTMLElement): boolean {
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  const role = el.getAttribute("role");
  if (role && ARROW_KEY_WIDGET_ROLES.includes(role)) return true;
  if (el.hasAttribute("data-radix-scroll-area-viewport")) return true;
  return false;
}

// Returns true only when `el` has a scrollable overflow style AND still has
// room to scroll in the requested direction. Both conditions must be met.
function canScroll(el: Element, axis: ScrollAxis, direction: number): boolean {
  const s = window.getComputedStyle(el);
  if (axis === "y") {
    const ov = s.overflowY;
    if (ov !== "auto" && ov !== "scroll" && ov !== "overlay") return false;
    return direction > 0 ? el.scrollTop < el.scrollHeight - el.clientHeight - 1 : el.scrollTop > 0;
  } else {
    const ov = s.overflowX;
    if (ov !== "auto" && ov !== "scroll" && ov !== "overlay") return false;
    return direction > 0 ? el.scrollLeft < el.scrollWidth - el.clientWidth - 1 : el.scrollLeft > 0;
  }
}

// Walks up the DOM from `start` and returns the first ancestor that can
// actually scroll in the given axis and direction.
function getScrollableAncestor(start: Element | null, axis: ScrollAxis, direction: number): Element | null {
  let el: Element | null = start;
  while (el && el !== document.body && el !== document.documentElement) {
    if (canScroll(el, axis, direction)) return el;
    el = el.parentElement;
  }
  return null;
}

// Steps 1–2: walk up from the event target, then from the focused element.
function getFocusScrollTarget(eventTarget: HTMLElement, axis: ScrollAxis, direction: number): Element | null {
  // 1. Walk up from the element that received the keydown event
  const fromTarget = getScrollableAncestor(eventTarget, axis, direction);
  if (fromTarget) return fromTarget;

  // 2. Walk up from the currently focused element (may differ from event target)
  const active = document.activeElement;
  if (active && active !== eventTarget) {
    const fromActive = getScrollableAncestor(active, axis, direction);
    if (fromActive) return fromActive;
  }
  return null;
}

// Class-based overflow elements first (fast path), then elements with a
// computed overflow:auto/scroll/overlay but no matching class.
function collectOverflowCandidates(root: HTMLElement, axis: ScrollAxis): HTMLElement[] {
  const classSelector =
    axis === "x"
      ? ".overflow-auto, .overflow-x-auto, .overflow-x-scroll, .overflow-scroll"
      : ".overflow-auto, .overflow-y-auto, .overflow-y-scroll, .overflow-scroll, .custom-scrollbar";

  // Build candidate list from class-based selector first (fast path)
  const seen = new Set<Element>();
  const candidates: HTMLElement[] = [];
  for (const c of root.querySelectorAll<HTMLElement>(classSelector)) {
    seen.add(c);
    candidates.push(c);
  }
  // Supplement with elements that have computed overflow but no matching class
  for (const c of root.querySelectorAll<HTMLElement>("*")) {
    if (seen.has(c)) continue;
    const s = window.getComputedStyle(c);
    const ov = axis === "x" ? s.overflowX : s.overflowY;
    if (ov === "auto" || ov === "scroll" || ov === "overlay") candidates.push(c);
  }
  return candidates;
}

function getInnerScrollTarget(root: HTMLElement, axis: ScrollAxis, direction: number): Element | null {
  for (const c of collectOverflowCandidates(root, axis)) {
    const rect = c.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue; // hidden element
    if (canScroll(c, axis, direction)) return c;
  }
  return null;
}

// Full resolution strategy — returns the best scroll target or null.
// Null means "nothing can scroll; do not preventDefault".
export function getBestScrollTarget(eventTarget: HTMLElement, axis: ScrollAxis, direction: number): Element | null {
  const fromFocus = getFocusScrollTarget(eventTarget, axis, direction);
  if (fromFocus) return fromFocus;

  // 3. Try #main-content directly (the primary scroll container in all
  //    shells). Falls back to the first <main> for non-shell pages.
  const main = document.getElementById("main-content") ?? document.querySelector<HTMLElement>("main");
  if (main && canScroll(main, axis, direction)) return main;

  // 4. Scan inside <main> (or body) for Tailwind overflow class elements
  //    and elements with computed overflow:auto/scroll.
  //    Covers full-height pages (e.g. Tracking) where an inner div scrolls.
  const inner = getInnerScrollTarget(main || document.body, axis, direction);
  if (inner) return inner;

  // 5. Final fallback: the document scroll root (usually <html>)
  const scrollRoot = document.scrollingElement;
  if (scrollRoot && canScroll(scrollRoot, axis, direction)) return scrollRoot;

  return null; // nothing scrollable found
}
