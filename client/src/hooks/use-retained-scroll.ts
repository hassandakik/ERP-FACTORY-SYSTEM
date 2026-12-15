import { useLayoutEffect, useRef } from "react";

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
      if (scrollers.size >= 100) {
        for (const node of scrollers) if (!node.isConnected) scrollers.delete(node);
      }
      scrollers.add(event.target);
    };
    const capture = () => {
      const marked = container.querySelectorAll<HTMLElement>(
        '[data-history-scroll-region], [data-table-scroll-region], [data-horizontal-scroll-region], [data-testid$="-scroll-region"]'
      );
      for (const node of marked) scrollers.add(node);
      saved.current = [
        position(main),
        ...Array.from(scrollers)
          .filter((node) => container.contains(node))
          .map(position),
      ];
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
    window.addEventListener("pushState", capture, true);
    window.addEventListener("popstate", capture, true);
    return () => {
      container.removeEventListener("scroll", track, true);
      window.removeEventListener("pushState", capture, true);
      window.removeEventListener("popstate", capture, true);
    };
  }, [active, key, main, container]);
}
