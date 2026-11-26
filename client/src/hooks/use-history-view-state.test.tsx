import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { scopedHistoryViewState, useHistoryViewState } from "./use-history-view-state";

const useView = scopedHistoryViewState("test-page");
let uninstall: (() => void) | null = null;

function goBack(): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener("popstate", () => resolve(), { once: true });
    window.history.back();
  });
}

beforeEach(() => {
  window.history.replaceState({}, "", "/stock?tab=items");
  const main = document.createElement("div");
  main.id = "main-content";
  document.body.appendChild(main);
  uninstall = installErpNavigationHistory("user-1:company-1");
});

afterEach(() => {
  cleanup();
  uninstall?.();
  uninstall = null;
  document.body.innerHTML = "";
});

describe("history view state", () => {
  it("keeps browsing state per history visit and restores it on Back", async () => {
    const first = renderHook(() => useView("search", ""));
    act(() => first.result.current[1]("cotton"));
    expect(first.result.current[0]).toBe("cotton");
    first.unmount();

    window.history.pushState({}, "", "/stock?tab=items");
    const second = renderHook(() => useView("search", ""));
    expect(second.result.current[0]).toBe("");
    second.unmount();

    await goBack();
    const restored = renderHook(() => useView("search", ""));
    expect(restored.result.current[0]).toBe("cotton");
  });

  it("scoped fields share storage with the equivalent prefixed key", () => {
    const scoped = renderHook(() => useView("page", 1));
    act(() => scoped.result.current[1]((page) => page + 2));
    scoped.unmount();
    const direct = renderHook(() => useHistoryViewState("test-page:page", 1));
    expect(direct.result.current[0]).toBe(3);
  });

  it("falls back to plain component state when no workspace history is installed", () => {
    uninstall?.();
    uninstall = null;
    const first = renderHook(() => useView("search", () => "initial"));
    act(() => first.result.current[1]("typed"));
    expect(first.result.current[0]).toBe("typed");
    first.unmount();
    const next = renderHook(() => useView("search", () => "initial"));
    expect(next.result.current[0]).toBe("initial");
  });
});
