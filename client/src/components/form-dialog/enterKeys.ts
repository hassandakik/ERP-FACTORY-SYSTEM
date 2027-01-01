import type { KeyboardEvent } from "react";

/**
 * Enter in these fields never confirms the dialog (for money and stock steps): a barcode scanner ends every
 * scan with Enter, and the change must only happen when the user presses the button.
 */
export function ignoreEnterInFields(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
}

/** Enter in a search or scan field runs the search instead of confirming the dialog. */
export function runOnEnter(run: () => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    run();
  };
}
