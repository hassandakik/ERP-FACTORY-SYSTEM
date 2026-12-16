import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceNavigationHistory } from "@/app/useWorkspaceNavigationHistory";
import { getWorkspaceHistoryEntryKey } from "@/lib/erp-navigation-history";
import { useEscapeBack } from "./use-escape-back";

function escape() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
}

async function stepBack() {
  await act(async () => {
    const popped = new Promise<void>((resolve) => {
      window.addEventListener("popstate", () => resolve(), { once: true });
    });
    escape();
    await popped;
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("signed-in workspace history", () => {
  it.each(["Owner", "POS"])("retraces sidebar and detail visits for %s", async (role) => {
    const start = "/stock?group=EG#row-350";
    window.history.replaceState({}, "", start);
    const fallback = vi.fn();
    renderHook(() => {
      useWorkspaceNavigationHistory(start, { id: 42, role }, { id: 7 });
      useEscapeBack(fallback, { priority: "app" });
      useEscapeBack(fallback);
    });
    const visits = [start, "/factory/daybook", "/properties/units", "/retail", "/pos", "/pos/edit/2"];
    const keys = [getWorkspaceHistoryEntryKey()];
    for (const url of visits.slice(1)) {
      window.history.pushState({}, "", url);
      keys.push(getWorkspaceHistoryEntryKey());
    }
    expect(new Set(keys).size).toBe(visits.length);
    for (let index = visits.length - 2; index >= 0; index--) {
      await stepBack();
      expect(location.pathname + location.search + location.hash).toBe(visits[index]);
      expect(getWorkspaceHistoryEntryKey()).toBe(keys[index]);
    }
    const back = vi.spyOn(history, "back").mockImplementation(() => undefined);
    escape();
    expect(back).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
  });

  it("does not queue a second back before the browser changes entries", () => {
    history.replaceState({}, "", "/stock");
    renderHook(() => {
      useWorkspaceNavigationHistory("/stock", { id: 1 }, { id: 7 });
      useEscapeBack(vi.fn(), { priority: "app" });
    });
    history.pushState({}, "", "/factory/daybook");
    history.replaceState({}, "", "/properties/units");
    expect(history.state.__erpNavigation.from).toBe("/stock");
    const back = vi.spyOn(history, "back").mockImplementation(() => undefined);
    escape();
    escape();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("stops at a company change even with earlier browser history", () => {
    history.replaceState({}, "", "/properties/units");
    const fallback = vi.fn();
    const { rerender } = renderHook(
      (id) => {
        useWorkspaceNavigationHistory(location.pathname, { id: 1 }, { id });
        useEscapeBack(fallback, { priority: "app" });
      },
      { initialProps: 7 }
    );
    history.pushState({}, "", "/properties/units/2");
    const old = getWorkspaceHistoryEntryKey();
    rerender(8);
    expect(getWorkspaceHistoryEntryKey()).not.toBe(old);
    const back = vi.spyOn(history, "back").mockImplementation(() => undefined);
    escape();
    expect(back).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
  });
});
