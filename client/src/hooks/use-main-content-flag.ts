import { useEffect } from "react";

/**
 * Marks `#main-content` with `attribute` while the calling component is mounted and `active`,
 * so workspace CSS can react to what the page holds without `:has()` (outside the Firefox
 * 110+ baseline). The value counts the components holding the flag; the last one removes it.
 */
export function useMainContentFlag(attribute: string, active = true): void {
  useEffect(() => {
    if (!active) return;
    const main = document.getElementById("main-content");
    if (!main) return;
    main.setAttribute(attribute, String(Number(main.getAttribute(attribute) ?? "0") + 1));
    return () => {
      const remaining = Number(main.getAttribute(attribute) ?? "1") - 1;
      if (remaining > 0) main.setAttribute(attribute, String(remaining));
      else main.removeAttribute(attribute);
    };
  }, [attribute, active]);
}
