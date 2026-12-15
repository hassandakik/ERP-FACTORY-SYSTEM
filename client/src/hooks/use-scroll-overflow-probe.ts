import { useEffect, type RefObject } from "react";

export const SCROLL_OVERFLOW_SELECTOR =
  '.erp-mobile-scroll-tabs, [data-responsive-tabs="true"], [data-table-scroll-region], [data-horizontal-scroll="true"]';
const ATTR = "data-scroll-overflow";

export type ScrollOverflowState = "none" | "start" | "end" | "both";

/** Which edges of a sideways scroller still hide content. */
export function readScrollOverflow(
  el: Pick<HTMLElement, "scrollWidth" | "clientWidth" | "scrollLeft">
): ScrollOverflowState {
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 1) return "none";
  // RTL scrollLeft is negative in modern browsers; use the magnitude.
  const pos = Math.abs(el.scrollLeft);
  const atStart = pos <= 1;
  const atEnd = pos >= max - 1;
  if (atStart && atEnd) return "none";
  if (atStart) return "end";
  if (atEnd) return "start";
  return "both";
}

function update(el: HTMLElement) {
  const next = readScrollOverflow(el);
  if (el.getAttribute(ATTR) !== next) el.setAttribute(ATTR, next);
}

/**
 * Marks sideways-scrolling tab strips inside `rootRef` with `data-scroll-overflow`
 * ("none" | "start" | "end" | "both") so CSS can fade the edge that still hides tabs. One
 * capture-phase scroll listener and one ResizeObserver cover every strip, including strips
 * mounted later (MutationObserver). Nothing is rendered; it only toggles the attribute.
 */
export function useScrollOverflowProbe(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (typeof ResizeObserver === "undefined" || typeof MutationObserver === "undefined") return;

    // The shell can mount an access/loading boundary before the workspace element exists, so the
    // ref may still be empty when this effect first runs; keep looking until it is there.
    let retry: ReturnType<typeof setTimeout> | null = null;
    let cleanupAttached: (() => void) | null = null;
    const start = () => {
      const root = rootRef.current;
      if (!root) {
        retry = setTimeout(start, 150);
        return;
      }
      cleanupAttached = attach(root);
    };
    start();
    return () => {
      if (retry) clearTimeout(retry);
      cleanupAttached?.();
    };
  }, [rootRef]);
}

function attach(root: HTMLElement): () => void {
  {
    const tracked = new Set<HTMLElement>();
    const resize = new ResizeObserver((entries) => {
      for (const entry of entries) update(entry.target as HTMLElement);
    });

    const track = (el: HTMLElement) => {
      if (tracked.has(el)) return;
      tracked.add(el);
      resize.observe(el);
      update(el);
    };
    // A table update can insert hundreds of rows. Only inspect added
    // subtrees instead of querying the entire workspace on every mutation.
    const trackSubtree = (node: Node) => {
      if (!(node instanceof HTMLElement) || !root.contains(node)) return;
      if (node.matches(SCROLL_OVERFLOW_SELECTOR)) track(node);
      node.querySelectorAll<HTMLElement>(SCROLL_OVERFLOW_SELECTOR).forEach(track);
    };

    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && tracked.has(target)) update(target);
    };

    root.querySelectorAll<HTMLElement>(SCROLL_OVERFLOW_SELECTOR).forEach(track);
    root.addEventListener("scroll", onScroll, { capture: true, passive: true });
    const mutations = new MutationObserver((records) => {
      let hadRemovals = false;
      for (const record of records) {
        const target = record.target;
        if (target instanceof HTMLElement && root.contains(target) && target.matches(SCROLL_OVERFLOW_SELECTOR)) {
          track(target);
        }
        for (const node of Array.from(record.addedNodes)) trackSubtree(node);
        hadRemovals ||= record.removedNodes.length > 0;
      }
      if (hadRemovals) {
        for (const el of tracked) {
          if (!root.contains(el)) {
            resize.unobserve(el);
            el.removeAttribute(ATTR);
            tracked.delete(el);
          }
        }
      }
    });
    mutations.observe(root, { childList: true, subtree: true });

    return () => {
      root.removeEventListener("scroll", onScroll, { capture: true });
      mutations.disconnect();
      resize.disconnect();
      for (const el of tracked) el.removeAttribute(ATTR);
      tracked.clear();
    };
  }
}
