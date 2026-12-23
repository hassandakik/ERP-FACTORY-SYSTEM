import { hasAnyOpenDialog } from "./escape-overlays";
import type { AriaRole, KeyboardEvent, MouseEvent } from "react";

/** The event an activation handler receives: the click, or the Enter/Space keydown. */
export type ActivationEvent<E extends Element = HTMLElement> = MouseEvent<E> | KeyboardEvent<E>;

export interface ActivationOptions {
  /**
   * ARIA role for the element. Defaults to "button". Pass `null` to set no role:
   * use that for <tr>/<td> (keeps table semantics) and for containers that hold
   * their own buttons or inputs (a role="button" may not contain other controls).
   */
  role?: AriaRole | null;
}

export interface ActivationProps<E extends Element = HTMLElement> {
  role?: AriaRole;
  tabIndex: 0;
  onClick: (event: MouseEvent<E>) => void;
  onKeyDown: (event: KeyboardEvent<E>) => void;
}

/**
 * Makes a non-interactive element (a clickable card, table row or cell) usable
 * with the keyboard: it becomes focusable and Enter or Space call `onActivate`,
 * just as a click does. Spread the result on the element:
 *
 *   <tr {...activationProps(() => open(row.id), { role: null })}>
 *
 * Keydowns that bubble up from a nested control (an inner button, input or
 * checkbox) are ignored, so pressing Enter there does not also activate the
 * row. Prefer a real <button type="button"> whenever the element can be one.
 */
export function activationProps<E extends Element = HTMLElement>(
  onActivate: (event: ActivationEvent<E>) => void,
  options: ActivationOptions = {}
): ActivationProps<E> {
  const role = options.role === undefined ? "button" : options.role;
  return {
    ...(role === null ? {} : { role }),
    tabIndex: 0,
    onClick: (event) => onActivate(event),
    onKeyDown: (event) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "Enter") {
        onActivate(event);
      } else if (event.key === " " || event.key === "Spacebar") {
        // Space would otherwise scroll the page.
        event.preventDefault();
        onActivate(event);
      }
    },
  };
}

// Capture-phase shortcuts run before a focused link or field can consume the key.
export function shouldIgnoreTableShortcut(event: globalThis.KeyboardEvent) {
  return (
    hasAnyOpenDialog() ||
    event.defaultPrevented ||
    (event.target instanceof Element &&
      Boolean(
        event.target.closest(
          'a[href], button, input, select, textarea, [contenteditable="true"], [role="button"], [role="combobox"]'
        )
      ))
  );
}
