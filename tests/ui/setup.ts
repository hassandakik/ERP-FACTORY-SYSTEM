import "@testing-library/jest-dom";
import { beforeEach, vi } from "vitest";

// Every UI test runs on the same calendar day. Tests and pages both read
// "today" from `new Date()`; on the real clock a run that crosses midnight, or
// a UTC date (`toISOString`) read near midnight local time, gives the test and
// the page different days, and year-boundary fixtures drift. Only `Date` is
// faked — timers stay real — and the clock keeps moving from local noon on a
// fixed mid-month day, so elapsed-time logic still works and no UTC offset can
// change the date. A test that needs another day calls vi.setSystemTime; one
// that installs its own fake timers keeps them (in beforeAll they last the
// whole file), starting from the same fixed day; once a test goes back to
// real timers, the next test gets the Date-only clock again.
export const UI_TEST_NOW = new Date(2026, 5, 15, 12, 0, 0);
const freezeUiTestDate = () => {
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(UI_TEST_NOW);
};
freezeUiTestDate();
beforeEach(freezeUiTestDate);

// jsdom does not implement ResizeObserver — stub it so components using it don't crash
global.ResizeObserver = class ResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
};

// Radix dropdown/dialog primitives use pointer-capture and scroll APIs that
// jsdom does not provide. These no-op shims model the browser surface without
// changing component behaviour under test.
// Guarded so a pure-logic file can opt into `@vitest-environment node`.
if (typeof HTMLElement !== "undefined") {
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = () => undefined;
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => undefined;
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => undefined;
  }
}

// jsdom 30.1 implements "focus fixup": once the focused element is removed
// (e.g. a menu unmounting in cleanup), the Document itself becomes the focused
// area, and the next element.focus() dispatches `blur` at `window` with that
// element as relatedTarget. Browsers never fire a window blur for focus moving
// within the page, and Radix menus close on window blur, so a menu opened after
// any focused node was removed would close in the same commit. Swallow only that
// in-document case; a real window blur (relatedTarget null) still propagates.
if (typeof window !== "undefined" && typeof Node !== "undefined") {
  window.addEventListener(
    "blur",
    (event) => {
      const next = (event as FocusEvent).relatedTarget;
      // The target is the Window (not a Node); under vitest `window` is a proxy, so
      // an identity check against it would never match.
      if (!(event.target instanceof Node) && next instanceof Node && document.contains(next)) {
        event.stopImmediatePropagation();
      }
    },
    { capture: true }
  );
}

// A modal Radix dialog or menu sets `pointer-events: none` on <body> while it is
// open and clears it when it closes. Testing Library's cleanup unmounts a test's
// tree with the modal still open, and Radix does not clear the lock on that path,
// so it leaked into the next test and user-event refused to click anything there.
// Each test starts with the body as a page load leaves it.
if (typeof document !== "undefined") {
  beforeEach(() => {
    document.body.style.removeProperty("pointer-events");
  });
}
