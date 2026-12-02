/**
 * The shell-wide scroll keys move the nearest scrollable container, but never
 * take arrow keys from text inputs, selects or ARIA widgets, and never claim a
 * key when nothing can scroll in that direction.
 */
import React from "react";
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGlobalScrollKeys } from "@/app/useGlobalScrollKeys";

function scrollable(element: HTMLElement, { scrollHeight = 2000, clientHeight = 400 } = {}) {
  Object.defineProperty(element, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: clientHeight });
  const scrollBy = vi.fn();
  element.scrollBy = scrollBy as unknown as typeof element.scrollBy;
  return scrollBy;
}

function press(target: Element, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => cleanup());

describe("global scroll keys", () => {
  it("scrolls the container around the focused row and leaves editable targets alone", () => {
    renderHook(() => useGlobalScrollKeys(vi.fn()));
    render(
      <div data-testid="panel" style={{ overflowY: "auto" }}>
        <div data-testid="row" tabIndex={0}>
          Row
        </div>
        <input data-testid="amount" />
        <textarea data-testid="notes" />
        <div role="listbox" data-testid="options" tabIndex={0} />
      </div>
    );
    const scrollBy = scrollable(screen.getByTestId("panel"));

    const down = press(screen.getByTestId("row"), "ArrowDown");
    expect(down.defaultPrevented).toBe(true);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 80, behavior: "auto" });

    for (const id of ["amount", "notes", "options"]) {
      const event = press(screen.getByTestId(id), "ArrowDown");
      expect(event.defaultPrevented, id).toBe(false);
    }
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it("does not claim a key when nothing can scroll that way", () => {
    renderHook(() => useGlobalScrollKeys(vi.fn()));
    render(
      <div data-testid="panel" style={{ overflowY: "auto" }}>
        <div data-testid="row" tabIndex={0}>
          Row
        </div>
      </div>
    );
    // Already at the top: Up has nowhere to go.
    const scrollBy = scrollable(screen.getByTestId("panel"));
    const up = press(screen.getByTestId("row"), "ArrowUp");
    expect(up.defaultPrevented).toBe(false);
    expect(scrollBy).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId("row"), { key: "PageDown" });
    expect(scrollBy).toHaveBeenCalledWith({ top: window.innerHeight * 0.85, behavior: "auto" });
  });
});
