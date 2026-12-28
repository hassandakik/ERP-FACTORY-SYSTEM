import { useCallback, useEffect, useRef, type RefObject } from "react";
import { verticalScroller } from "@/components/ui/vertical-scroller";

/** Start the next step this far before its place comes into view, so scrolling rarely waits. */
const LOOKAHEAD_PX = 600;
/** Steps loaded without the reader scrolling. A short or collapsed list must not fetch everything. */
const MAX_UNPROMPTED_LOADS = 2;

/**
 * Calls `load` when the marker nears the visible area. `step` is what has loaded so far; one step
 * asks for the next only once. Without IntersectionObserver the caller's button is the way on.
 */
export function useLoadOnApproach(
  marker: RefObject<HTMLElement | null>,
  { step, enabled, load }: { step: number; enabled: boolean; load: () => void }
) {
  const unprompted = useRef(0);
  const requested = useRef(0);
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
  }, [load]);

  const request = useCallback(() => {
    if (requested.current === step || unprompted.current >= MAX_UNPROMPTED_LOADS) return;
    requested.current = step;
    unprompted.current += 1;
    latestLoad.current();
  }, [step]);

  useEffect(() => {
    const element = marker.current;
    if (!enabled || !element || typeof IntersectionObserver === "undefined") return;
    // A step asked for earlier may have been reset by a filter, or have failed and been retried.
    requested.current = 0;
    let near = false;
    const root = verticalScroller(element);
    const observer = new IntersectionObserver(
      (entries) => {
        near = entries[entries.length - 1]?.isIntersecting ?? false;
        if (near) request();
      },
      { root, rootMargin: `0px 0px ${LOOKAHEAD_PX}px 0px` }
    );
    observer.observe(element);
    const scrolled = () => {
      unprompted.current = 0;
      if (near) request();
    };
    // Scroll events do not bubble; capturing on the document covers a list that starts to scroll later.
    document.addEventListener("scroll", scrolled, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      document.removeEventListener("scroll", scrolled, { capture: true });
    };
  }, [enabled, marker, request]);
}
