import { createElement, type HTMLAttributes, type KeyboardEvent, type MouseEvent } from "react";

type StopRowActivationProps = HTMLAttributes<HTMLElement> & {
  /** Element to render. Use "td" for a table cell and "span" inside inline content. Defaults to "div". */
  as?: "div" | "span" | "td";
  /** Cell span when rendered as a "td". */
  colSpan?: number;
  /** When false, clicks and keys pass through to the row as usual. Defaults to true. */
  enabled?: boolean;
};

/**
 * Wraps controls (buttons, checkboxes, menus, inline editors) that sit inside a
 * clickable row or card, so using them does not also activate the row: clicks
 * and Enter/Space keydowns inside stop here instead of bubbling up to the
 * row's onClick / activationProps handler.
 *
 * This is the one place a click handler sits on a non-interactive element on
 * purpose: it only stops propagation and is never an action of its own, so it
 * needs no keyboard equivalent (the eslint rule for onClick-without-onKeyDown
 * does not apply). Everything else uses a <button> or activationProps from
 * @/lib/keyboardActivation.
 */
export function StopRowActivation({
  as = "div",
  enabled = true,
  onClick,
  onKeyDown,
  ...props
}: StopRowActivationProps) {
  return createElement(as, {
    ...props,
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (enabled) event.stopPropagation();
      onClick?.(event);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (enabled && (event.key === "Enter" || event.key === " " || event.key === "Spacebar")) {
        event.stopPropagation();
      }
      onKeyDown?.(event);
    },
  });
}
