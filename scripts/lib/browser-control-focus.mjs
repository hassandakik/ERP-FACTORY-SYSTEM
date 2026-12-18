/** Runs as one browser task, so an asynchronous form rerender cannot invalidate a marked selector. */
export function focusVisibleControls(scannerSelectors) {
  const visible = (element) => {
    if (!(element instanceof HTMLElement)) return false;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return !element.hasAttribute("disabled") && style.display !== "none" &&
      style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  };
  const exercise = (element) => {
    if (!element) return null;
    element.focus();
    const focused = document.activeElement === element;
    if (focused) element.blur();
    return focused;
  };
  const text = Array.from(document.querySelectorAll(
    '#main-content input[type="search"], #main-content input[type="text"], #main-content input:not([type]), #main-content textarea',
  )).find(visible);
  const focusedTextControl = exercise(text);
  let scannerFocused = null;
  for (const selector of scannerSelectors) {
    const scanner = document.querySelector(`#main-content ${selector}`);
    if (!visible(scanner)) continue;
    scannerFocused = exercise(scanner);
    break;
  }
  return { focusedTextControl, scannerFocused };
}
