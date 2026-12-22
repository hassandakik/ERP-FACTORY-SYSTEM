import * as React from "react";

import { EMPTY_LAYOUT, type OverflowLayout } from "@/components/ui/tabs-context";

/* Measuring and scrolling helpers for the tab bar (see tabs.tsx). */

export function sameLayout(a: OverflowLayout, b: OverflowLayout) {
  return (
    a.promoted === b.promoted && a.hidden.length === b.hidden.length && a.hidden.every((k, i) => k === b.hidden[i])
  );
}

function horizontalChrome(element: HTMLElement) {
  const style = getComputedStyle(element);
  return (
    (parseFloat(style.paddingLeft) || 0) +
    (parseFloat(style.paddingRight) || 0) +
    (parseFloat(style.borderLeftWidth) || 0) +
    (parseFloat(style.borderRightWidth) || 0)
  );
}

/**
 * Decides which tabs fit. Runs synchronously before paint: it briefly lays every tab out at its
 * natural width (data-measuring), reads the widths, then lets React apply the result.
 */
export function computeOverflow(
  shell: HTMLElement,
  track: HTMLElement,
  list: HTMLElement,
  more: HTMLElement | null
): OverflowLayout {
  shell.dataset.measuring = "true";
  try {
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"][data-tab-key]')).filter(
      (tab) => tab.closest('[role="tablist"]') === list && !tab.closest("[hidden]")
    );
    const available = shell.clientWidth;
    if (tabs.length < 2 || available <= 0) return EMPTY_LAYOUT;

    const widths = tabs.map((tab) => tab.getBoundingClientRect().width);
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    const chrome = horizontalChrome(track);
    const total = widths.reduce((sum, w) => sum + w, 0) + gap * (tabs.length - 1) + chrome;
    if (total <= available + 0.5) return EMPTY_LAYOUT;

    const moreWidth = more?.getBoundingClientRect().width ?? 0;
    const budget = available - chrome - moreWidth - gap;
    const activeIndex = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true")
    );

    // The selected tab always stays; the others fill the space in their order.
    let used = widths[activeIndex];
    const visible = new Set<number>([activeIndex]);
    for (let i = 0; i < tabs.length; i++) {
      if (i === activeIndex) continue;
      if (used + gap + widths[i] > budget) break;
      used += gap + widths[i];
      visible.add(i);
    }

    const hidden: string[] = [];
    let lastVisibleBeforeGap = -1;
    tabs.forEach((tab, i) => {
      if (visible.has(i)) {
        if (hidden.length === 0) lastVisibleBeforeGap = i;
      } else {
        hidden.push(tab.dataset.tabKey as string);
      }
    });
    const promoted = activeIndex > lastVisibleBeforeGap ? (tabs[activeIndex].dataset.tabKey as string) : null;
    return { hidden, promoted };
  } finally {
    delete shell.dataset.measuring;
  }
}

/** Slides the highlight under the selected tab. Positioned against the track. */
export function placeIndicator(track: HTMLElement, list: HTMLElement, indicator: HTMLElement | null) {
  if (!indicator) return;
  const active = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  if (!active || active.closest('[role="tablist"]') !== list || active.offsetWidth === 0) {
    delete track.dataset.indicator;
    return;
  }
  const firstPlacement = track.dataset.indicator !== "ready";
  if (firstPlacement) indicator.style.transition = "none";
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.height = `${active.offsetHeight}px`;
  indicator.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
  track.dataset.indicator = "ready";
  if (firstPlacement) {
    // Re-enable the slide after the first, instant placement.
    void indicator.offsetWidth;
    indicator.style.transition = "";
  }
}

/** Scroll both levels when a strip lives inside the shared swipe container.
 * A nested, width-constrained list may scroll internally as well as its parent.
 * Use physical geometry so LTR and RTL browsers handle scrollLeft consistently.
 */
export function scrollSelectedTabIntoView(node: HTMLElement | null) {
  const list = node?.closest<HTMLElement>('[role="tablist"]');
  if (!node || !list) return;

  const outer = list.closest<HTMLElement>(".erp-mobile-scroll-tabs");
  const scrollables = outer && outer !== list ? [list, outer] : [list];

  for (const scroller of scrollables) {
    if (scroller.scrollWidth <= scroller.clientWidth + 1) continue;
    const view = scroller.getBoundingClientRect();
    const tab = node.getBoundingClientRect();
    // Keep the selected label beyond the 2.5rem overflow fade when there are
    // tabs on either side. At a hard scroll boundary, the scroll is clamped.
    const gap = Math.min(40, scroller.clientWidth / 8);
    if (tab.left < view.left + gap) {
      scroller.scrollLeft -= view.left + gap - tab.left;
    } else if (tab.right > view.right - gap) {
      scroller.scrollLeft += tab.right - view.right + gap;
    }
  }
}

/** Reposition the active tab when zoom, container width, or its text changes.
 * Bars managed by TabsList no longer scroll ("More" holds what does not fit); this stays for
 * bespoke tabs (e.g. the editable Status Builder pages) inside their own scrolling strip.
 */
export function useActiveTabVisibility(ref: React.RefObject<HTMLElement | null>, active: boolean) {
  React.useEffect(() => {
    const node = ref.current;
    if (!active || !node) return;

    const list = node.closest<HTMLElement>('[role="tablist"]');
    const outer = list?.closest<HTMLElement>(".erp-mobile-scroll-tabs");
    const update = () => scrollSelectedTabIntoView(node);
    update();

    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const observed = [node, list, outer].filter((item): item is HTMLElement => item != null);
    observed.forEach((item) => resize?.observe(item));
    // Mobile browsers fire height-only resizes while their toolbars collapse during
    // vertical page scrolling; only a width change (rotation, zoom) can hide the tab.
    let lastWidth = window.innerWidth;
    const onWindowResize = () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      update();
    };
    window.addEventListener("resize", onWindowResize, { passive: true });
    return () => {
      resize?.disconnect();
      window.removeEventListener("resize", onWindowResize);
    };
  }, [active, ref]);
}

/**
 * Places the sliding highlight and marks a strip that holds a single tab: it has nothing to switch
 * to, so phones hide it (ui-tabs.css).
 */
export function placeIndicatorAndMarkSingleTab(
  shell: HTMLElement,
  track: HTMLElement,
  list: HTMLElement,
  indicator: HTMLElement | null
) {
  const ownTabs = Array.from(list.querySelectorAll('[role="tab"]')).filter(
    (tab) => tab.closest('[role="tablist"]') === list
  );
  shell.toggleAttribute("data-single-tab", ownTabs.length === 1);
  placeIndicator(track, list, indicator);
}
