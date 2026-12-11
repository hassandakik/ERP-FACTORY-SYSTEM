import { useEffect, useState } from "react";

import { CARD_LAYOUT_QUERY, MOBILE_BREAKPOINT } from "@/lib/breakpoints";

function matchesCardLayout(query: string): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia !== "function") return window.innerWidth < MOBILE_BREAKPOINT;
  return window.matchMedia(query).matches;
}

/**
 * True while a page that switches between phone cards (`md:hidden phone-land:block`)
 * and a desktop table (`hidden md:block phone-land:hidden`) should show its cards.
 * Lets those pages mount only the layout on screen instead of hiding the other
 * one with CSS, which doubled every row's render and DOM cost. Pass MOBILE_QUERY
 * for pages whose cards use plain `md:hidden` (no landscape-phone variant).
 */
export function useCardLayout(query: string = CARD_LAYOUT_QUERY): boolean {
  const [cards, setCards] = useState(() => matchesCardLayout(query));

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      const update = () => setCards(window.innerWidth < MOBILE_BREAKPOINT);
      update();
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const mql = window.matchMedia(query);
    const onChange = () => setCards(mql.matches);
    onChange();
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [query]);

  return cards;
}
