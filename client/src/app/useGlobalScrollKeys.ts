import { useEffect } from "react";
import { hasActiveEscapeHandler } from "@/hooks/use-escape-back";
import { getBestScrollTarget, isEditableTarget } from "./scrollKeyTargets";

const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"];

const OPEN_OVERLAY_SELECTOR =
  '[data-state="open"][role="dialog"], [data-state="open"][role="alertdialog"], [data-state="open"][data-radix-popper-content-wrapper], [data-state="open"][role="listbox"], [data-state="open"][role="menu"]';

const FORWARD_SCROLL_KEYS = ["ArrowDown", "ArrowRight", "PageDown", "End"];

function verticalScrollAmount(key: string, step: number, pageFraction: number): number {
  const page = window.innerHeight * pageFraction;
  const amounts: Record<string, number> = {
    ArrowDown: step,
    ArrowUp: -step,
    PageDown: page,
    PageUp: -page,
    End: 99999,
  };
  return amounts[key] ?? -99999; // Home
}

// ── Arrow / page-scroll handling ────────────────────────────────────
// We intercept these only when we find a container that CAN scroll.
// If nothing can scroll, we return early and let the browser / local
// handlers handle the key (cursor movement, Radix navigation, etc.).
function handleScrollKey(e: KeyboardEvent, target: HTMLElement): void {
  // Always let editable elements and ARIA widgets handle their own arrows
  if (isEditableTarget(target)) return;
  // A focused tab's Left/Right/Home/End move between tabs (the shared TabsList
  // handles them); scrolling an unrelated container here would swallow them.
  if (target.closest('[role="tab"]') && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;

  const isHorizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
  const axis: "x" | "y" = isHorizontal ? "x" : "y";
  const direction = FORWARD_SCROLL_KEYS.includes(e.key) ? 1 : -1;

  const scrollTarget = getBestScrollTarget(target, axis, direction);
  if (!scrollTarget) {
    // No scrollable container found — do NOT preventDefault.
    // This preserves native browser behavior and local page handlers.
    return;
  }

  // Only now do we take ownership of the key.
  e.preventDefault();

  const step = 80;
  const pageFraction = 0.85;

  if (isHorizontal) {
    // Use "auto" (instant) so the page feels responsive to held arrow keys
    scrollTarget.scrollBy({ left: direction * step, behavior: "auto" });
  } else {
    scrollTarget.scrollBy({ top: verticalScrollAmount(e.key, step, pageFraction), behavior: "auto" });
  }
}

// ── Escape handling (preserved exactly) ──────────────────────────────
function handleEscapeKey(e: KeyboardEvent, target: HTMLElement, handleGoBack: () => void): void {
  // If a page registered its own Esc handler (useEscapeBack), defer to it
  // entirely — including its own input/overlay guards — so we don't
  // accidentally blur an input or navigate before the page hook runs.
  if (hasActiveEscapeHandler()) return;

  const isInput =
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable;

  if (isInput) {
    (target as HTMLInputElement).blur();
    return;
  }

  const hasOpenOverlay = document.querySelector(OPEN_OVERLAY_SELECTOR);
  if (hasOpenOverlay) return;

  e.preventDefault();
  handleGoBack();
}

/**
 * Registers a global keydown listener that:
 *  1. Intercepts Arrow / PageUp / PageDown / Home / End keys and scrolls the
 *     nearest scrollable container in the requested direction.
 *  2. Handles Escape: defers to page-level handlers (useEscapeBack), blurs
 *     inputs, and falls back to calling `handleGoBack` when no overlay is open.
 *
 * RULE: never calls e.preventDefault() unless a scrollable element exists AND
 * can actually move in the requested direction. Violating this blocks cursor
 * movement in inputs, Radix widget keyboard navigation, and native browser
 * behavior.
 */
export function useGlobalScrollKeys(handleGoBack: () => void): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (SCROLL_KEYS.includes(e.key)) {
        handleScrollKey(e, target);
        return;
      }
      if (e.key !== "Escape") return;
      handleEscapeKey(e, target, handleGoBack);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [handleGoBack]);
}
