import { useLayoutEffect, useRef } from "react";

const MAX_SCROLLERS = 100;

type Offset = { node: HTMLElement; top: number; left: number };
const restored = new WeakMap<HTMLElement, string>();

export function restoredBeforePaint(main: HTMLElement, key: string | null) {
  return key !== null && restored.get(main) === key;
}

function position(node: HTMLElement): Offset {
  return { node, top: node.scrollTop, left: node.scrollLeft };
}

function apply({ node, top, left }: Offset) {
  if (!node.isConnected || (node.scrollTop === top && node.scrollLeft === left)) return;
  const behavior = node.style.scrollBehavior;
  node.style.scrollBehavior = "auto";
  node.scrollLeft = left;
  node.scrollTop = top;
  node.style.scrollBehavior = behavior;
}

// Node references live only as long as the corresponding retained visit.
// Capture before Wouter reconciles, including native Back and Forward.
export function useRetainedScroll(active: boolean, key: string, main: HTMLElement, container: HTMLElement) {
  const saved = useRef<Offset[] | null>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const scrollers = new Set<HTMLElement>();
    const track = (event: Event) => {
      if (!(event.target instanceof HTMLElement)) return;
      scrollers.delete(event.target);
      scrollers.add(event.target);
      if (scrollers.size > MAX_SCROLLERS) {
        const oldest = scrollers.values().next().value;
        if (oldest) scrollers.delete(oldest);
      }
    };
    const capture = () => {
      const marked = container.querySelectorAll<HTMLElement>(
        '[data-history-scroll-region], [data-table-scroll-region], [data-horizontal-scroll-region], [data-testid$="-scroll-region"]'
      );
      for (const node of scrollers) if (!container.contains(node)) scrollers.delete(node);
      for (const node of marked) {
        if (scrollers.size >= MAX_SCROLLERS) break;
        scrollers.add(node);
      }
      saved.current = [position(main), ...Array.from(scrollers, position)];
    };
    if (saved.current) {
      saved.current.forEach(apply);
      for (const { node } of saved.current) if (node !== main) scrollers.add(node);
      const ready = saved.current.every(
        ({ node, top, left }) =>
          node.isConnected && Math.abs(node.scrollTop - top) <= 1 && Math.abs(node.scrollLeft - left) <= 1
      );
      if (ready) restored.set(main, key);
      else restored.delete(main);
    } else {
      restored.delete(main);
    }
    container.addEventListener("scroll", track, true);
    // Native traversal may commit Wouter before a later popstate listener.
    // Capture before the browser changes entries where Navigation is available.
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const beforeTraversal = (event: Event) => {
      if ("navigationType" in event && event.navigationType === "traverse") capture();
    };
    navigation?.addEventListener("navigate", beforeTraversal);
    window.addEventListener("pushState", capture, true);
    window.addEventListener("popstate", capture, true);
    if (!navigation) window.addEventListener("workspace:before-back", capture);
    return () => {
      container.removeEventListener("scroll", track, true);
      navigation?.removeEventListener("navigate", beforeTraversal);
      window.removeEventListener("pushState", capture, true);
      window.removeEventListener("popstate", capture, true);
      window.removeEventListener("workspace:before-back", capture);
    };
  }, [active, key, main, container]);
}
