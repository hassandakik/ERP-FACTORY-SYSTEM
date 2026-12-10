import { useLayoutEffect, useRef } from "react";

/**
 * Publishes the rendered height of a shell's phone bottom navigation as
 * `--mobile-bottom-nav-height` on `<html>`, so fixed phone action bars (PhoneActionBar) sit above
 * the navigation instead of covering it. The variable is 0px while the navigation is hidden
 * (`sm:hidden` on tablets and desktops) and is removed when the navigation unmounts.
 */
export function useBottomNavHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    const root = document.documentElement;
    if (!element) return;

    const publish = () => {
      const height = element.getBoundingClientRect().height;
      root.style.setProperty("--mobile-bottom-nav-height", `${Math.round(height)}px`);
      if (height > 0) root.dataset.mobileBottomNav = "true";
      else delete root.dataset.mobileBottomNav;
    };

    publish();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", publish);
      return () => {
        window.removeEventListener("resize", publish);
        root.style.removeProperty("--mobile-bottom-nav-height");
        delete root.dataset.mobileBottomNav;
      };
    }
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--mobile-bottom-nav-height");
      delete root.dataset.mobileBottomNav;
    };
  }, []);

  return ref;
}
