import { verticalScroller } from "./vertical-scroller";

/**
 * Keeps every table's column headers in view, on pages and in dialogs.
 *
 * `position: sticky` (frozen-table-headers.css) pins a header to its nearest scroll container. A
 * wide table's sideways scroller and a rounded `overflow: hidden` card are both scroll containers,
 * yet neither scrolls up and down, so the header would leave with the rows. This module finds the
 * element that really scrolls vertically and hands the difference to the stylesheet.
 */
const HEADER_OFFSET = "--frozen-header-offset";
const HEADS = 'table:not([data-mobile-cards="true"], [aria-hidden="true"]:not([data-aria-hidden]) *) > thead';
/** Toolbars and page tabs pinned above a table. The column headers stop underneath them. */
const PINNED_BARS = '.sticky.top-0:not(thead, tr, th, td), .ui-tabs[data-sticky="true"]';

type HeadScrollers = {
  /** Nearest scroll container: what `position: sticky` is measured from. */
  port: HTMLElement;
  /** The ancestor that scrolls vertically. */
  viewport: HTMLElement;
};

/** The nearest ancestor that clips its content, whether or not it can scroll. */
function scrollContainer(element: Element): HTMLElement | null {
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if ([overflowX, overflowY].some((value) => value !== "visible" && value !== "clip")) return node;
  }
  return null;
}

function findScrollers(head: HTMLElement): HeadScrollers | null {
  const table = head.closest("table");
  const port = table && scrollContainer(table);
  const viewport = table && verticalScroller(table);
  return port && viewport ? { port, viewport } : null;
}

const contentTop = (element: HTMLElement) => element.getBoundingClientRect().top + element.clientTop;

/** The lowest edge of the bars currently pinned at the top of the viewport, over this table. */
function pinnedBarsBottom(viewport: HTMLElement, table: HTMLElement, top: number) {
  let bottom = top;
  const { left, right } = table.getBoundingClientRect();
  for (const bar of viewport.querySelectorAll<HTMLElement>(PINNED_BARS)) {
    if (bar.contains(table) || bar.closest("table")) continue;
    const rect = bar.getBoundingClientRect();
    const isPinned = rect.top <= top + 1 && rect.bottom > top && rect.height > 0;
    // Page tabs do not stick inside a dialog.
    if (getComputedStyle(bar).position !== "sticky") continue;
    if (isPinned && rect.left < right && rect.right > left) bottom = Math.max(bottom, rect.bottom);
  }
  return bottom;
}

/** Sticky inset that puts the header at `top`. The browser itself stops it at the last row. */
export function headerInset(top: number, portTop: number, portPadding: number) {
  return Math.round(top - portTop - portPadding);
}

function measureInset(head: HTMLElement, scrollers: HeadScrollers | null) {
  const table = head.closest("table");
  if (!scrollers || !table) return 0;
  const { port, viewport } = scrollers;
  const top = pinnedBarsBottom(viewport, table, contentTop(viewport));
  return headerInset(top, contentTop(port), Number.parseFloat(getComputedStyle(port).paddingTop) || 0);
}

/** Freezes the headers of every table under `root`, including ones added later. Returns the cleanup. */
export function bindFrozenHeaders(root: HTMLElement) {
  let frame: number | undefined;
  let scrollers = new Map<HTMLElement, HeadScrollers | null>();
  let stale = true;
  const tables = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => refresh());

  const watched = new Set<Element>();

  /** Follows the size of the tables on screen, and lets go of the ones that have closed. */
  const watchSizes = (heads: Iterable<HTMLElement>) => {
    for (const table of watched) {
      if (table.isConnected) continue;
      tables?.unobserve(table);
      watched.delete(table);
    }
    for (const { parentElement: table } of heads) {
      if (!table || watched.has(table)) continue;
      watched.add(table);
      tables?.observe(table);
    }
  };
  const collect = () => {
    scrollers = new Map();
    const heads = root.querySelectorAll<HTMLElement>(HEADS);
    for (const head of heads) {
      // A hidden table (another breakpoint's layout, a retained page) has no box to measure.
      if (head.getClientRects().length > 0) scrollers.set(head, findScrollers(head));
    }
    watchSizes(heads);
    stale = false;
  };
  const update = () => {
    frame = undefined;
    if (stale) collect();
    // Read every position before writing, so the page is laid out once per frame.
    const insets = Array.from(scrollers, ([head, found]) => [head, `${measureInset(head, found)}px`] as const);
    for (const [head, inset] of insets) {
      if (head.style.getPropertyValue(HEADER_OFFSET) !== inset) head.style.setProperty(HEADER_OFFSET, inset);
    }
  };
  const schedule = () => {
    frame ??= requestAnimationFrame(update);
  };
  function refresh() {
    stale = true;
    schedule();
  }

  const contents = new MutationObserver(refresh);
  contents.observe(root, { childList: true, subtree: true });
  // Scroll events do not bubble; capturing sees the page, dialogs and inner panels alike.
  root.addEventListener("scroll", schedule, { capture: true, passive: true });
  window.addEventListener("resize", refresh);
  schedule();
  return () => {
    contents.disconnect();
    tables?.disconnect();
    root.removeEventListener("scroll", schedule, { capture: true });
    window.removeEventListener("resize", refresh);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
