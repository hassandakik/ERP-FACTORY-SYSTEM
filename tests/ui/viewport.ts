/**
 * Emulates a viewport for components that choose their layout with matchMedia
 * (useCardLayout, useErpPhoneLayout, useIsMobile). jsdom has no matchMedia, so
 * those hooks otherwise read jsdom's 1024px innerWidth and pick desktop.
 */
import { afterEach } from "vitest";

const original = { matchMedia: window.matchMedia, innerWidth: window.innerWidth };

/** Answer each media query as a viewport of this width with a coarse touch pointer would. */
export function emulateViewport(width: number, height = 844) {
  const matches = (query: string) =>
    query.split(",").some((clause) => {
      const max = /max-width:\s*(\d+)px/.exec(clause);
      const min = /min-width:\s*(\d+)px/.exec(clause);
      const maxH = /max-height:\s*(\d+)px/.exec(clause);
      const touch = /hover:\s*none|pointer:\s*coarse/.test(clause);
      if (touch && width >= 1024) return false;
      if (max && width > Number(max[1])) return false;
      if (min && width < Number(min[1])) return false;
      if (maxH && height > Number(maxH[1])) return false;
      return Boolean(max || min || maxH || touch);
    });
  const listeners = new Set<() => void>();
  window.innerWidth = width;
  window.matchMedia = (query: string) => {
    const list = {
      get matches() {
        return matches(query);
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: (...args: never[]) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_: string, listener: (...args: never[]) => void) => {
        listeners.delete(listener);
      },
      addListener: (listener: (...args: never[]) => void) => {
        listeners.add(listener);
      },
      removeListener: (listener: (...args: never[]) => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: () => true,
    };
    return list as MediaQueryList;
  };
  return {
    /** Resize, then notify every subscribed media query (as a rotation or window resize does). */
    resize(nextWidth: number, nextHeight = height) {
      width = nextWidth;
      height = nextHeight;
      window.innerWidth = nextWidth;
      for (const listener of [...listeners]) listener();
    },
  };
}

afterEach(() => {
  window.matchMedia = original.matchMedia;
  window.innerWidth = original.innerWidth;
});
