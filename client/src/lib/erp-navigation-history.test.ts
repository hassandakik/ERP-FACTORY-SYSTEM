import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canGoBackToPreviousErpLocation,
  consumeErpScrollRestore,
  consumeWorkspaceScrollRegions,
  currentVisitRegions,
  goBackToPreviousErpLocation,
  installErpNavigationHistory,
} from "./erp-navigation-history";

let cleanup: (() => void) | null = null;
let main: HTMLDivElement;

beforeEach(() => {
  window.history.replaceState({}, "", "/stock?tab=items&page=3#inventory");
  main = document.createElement("div");
  main.id = "main-content";
  document.body.appendChild(main);
  cleanup = installErpNavigationHistory();
});

afterEach(() => {
  cleanup?.();
  cleanup = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("ERP navigation history", () => {
  it("releases all listeners when the first shell unmounts before the second", () => {
    cleanup?.();
    const push = history.pushState;
    const replace = history.replaceState;
    const first = installErpNavigationHistory("user:company");
    cleanup = installErpNavigationHistory("user:company");
    first();
    first();
    expect(history.pushState).not.toBe(push);
    cleanup();
    expect(history.pushState).toBe(push);
    expect(history.replaceState).toBe(replace);
    const systemBack = new Event("workspace:system-back", { cancelable: true });
    expect(window.dispatchEvent(systemBack)).toBe(true);
  });

  it("fences overlapping company shells even when the previous shell cleans up late", () => {
    cleanup?.();
    const previous = installErpNavigationHistory("user:first");
    history.pushState(null, "", "/stock-query/17");
    cleanup = installErpNavigationHistory("user:second");
    expect(canGoBackToPreviousErpLocation()).toBe(false);
    previous();
    history.pushState(null, "", "/stock-query/18");
    expect(canGoBackToPreviousErpLocation()).toBe(true);
  });

  it("rejects a scroll snapshot for another query on the same page", () => {
    main.scrollTop = 421;
    history.replaceState({}, "", "/stock?page=2");
    const otherPage = history.state;
    history.replaceState({}, "", "/stock?page=3");
    window.dispatchEvent(new PopStateEvent("popstate", { state: otherPage }));
    expect(consumeErpScrollRestore()).toBeNull();
    expect(consumeWorkspaceScrollRegions()).toBeNull();
  });

  it("drops a pending restoration when a redirect replaces its destination", () => {
    main.scrollTop = 231;
    history.replaceState({}, "", "/stock?page=2");
    window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
    history.replaceState({}, "", "/stock?page=3");
    expect(consumeErpScrollRestore()).toBeNull();
    expect(consumeWorkspaceScrollRegions()).toBeNull();
  });

  it("reads the exact Factory visit before popstate without crossing URLs or workspaces", () => {
    cleanup?.();
    const replace = window.history.replaceState.bind(window.history);
    const url = "/factory/stock-query";
    replace(null, "", url);
    cleanup = installErpNavigationHistory("user:factory");
    main.scrollTop = 575;
    window.history.replaceState(null, "", url);
    const visit = window.history.state;
    window.history.pushState(null, "", url + "/17");
    expect(currentVisitRegions()).toBeNull();

    // Simulate the browser exposing the destination before dispatching popstate.
    replace(visit, "", url);
    expect(consumeWorkspaceScrollRegions()).toBeNull();
    expect(currentVisitRegions()).toEqual([{ key: "main", top: 575, left: 0 }]);
    replace(visit, "", url + "?group=other");
    expect(currentVisitRegions()).toBeNull();

    cleanup();
    cleanup = installErpNavigationHistory("user:other");
    replace(visit, "", url);
    expect(currentVisitRegions()).toBeNull();
  });

  it("keeps one scoped visit for repeated navigation to the same URL", () => {
    cleanup?.();
    cleanup = installErpNavigationHistory("user:company");
    const origin = window.location.pathname + window.location.search + window.location.hash;
    window.history.pushState(null, "", "/stock-query");
    window.history.replaceState(null, "", "/stock?tab=query");
    const state = window.history.state;
    const length = window.history.length;

    window.history.pushState(null, "", "?tab=query");
    window.history.pushState(null, "", new URL(window.location.href));

    expect(window.history.length).toBe(length);
    expect(window.history.state).toEqual(state);
    expect(window.history.state.__erpNavigation.from).toBe(origin);
  });

  it("preserves distinct query, hash and explicit state visits and rejects foreign URLs", () => {
    cleanup?.();
    cleanup = installErpNavigationHistory("user:company");
    const length = window.history.length;
    window.history.pushState(null, "", "?tab=query");
    window.history.pushState(null, "", "#results");
    window.history.pushState({ step: 2 }, "", window.location.href);
    expect(window.history.length).toBe(length + 3);
    expect(window.history.state.step).toBe(2);
    expect(() => window.history.pushState(null, "", "https://other.invalid/stock?tab=query#results")).toThrow();
  });

  it("records the exact originating ERP URL on SPA pushes", () => {
    main.scrollTop = 418;

    window.history.pushState({ recordId: 77 }, "", "/stock-query/77?view=movement#details");

    expect(canGoBackToPreviousErpLocation()).toBe(true);
    expect(window.history.state).toMatchObject({
      recordId: 77,
      __erpNavigation: {
        version: 1,
        mode: "erp",
        from: "/stock?tab=items&page=3#inventory",
        entryUrl: "/stock-query/77?view=movement#details",
        scrollTop: 0,
      },
    });
  });

  it("persists the current scroll position before going back", () => {
    window.history.pushState({}, "", "/stock-query/77");
    main.scrollTop = 265;
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);

    expect(goBackToPreviousErpLocation()).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    expect(window.history.state.__erpNavigation.scrollTop).toBe(265);
  });

  it("captures the destination scroll position from browser Back/Forward", () => {
    window.dispatchEvent(
      new PopStateEvent("popstate", {
        state: {
          __erpNavigation: {
            version: 1,
            mode: "erp",
            from: null,
            entryUrl: "/stock?tab=items&page=3#inventory",
            scrollTop: 612,
          },
        },
      })
    );

    expect(consumeErpScrollRestore()).toBe(612);
    expect(consumeErpScrollRestore()).toBeNull();
  });

  it("hands nested scroll regions from browser Back/Forward to one consumer", () => {
    const regions = [{ key: "items-table", top: 240, left: 12 }];
    window.dispatchEvent(
      new PopStateEvent("popstate", {
        state: {
          __erpNavigation: {
            version: 1,
            mode: "erp",
            from: null,
            entryUrl: "/stock?tab=items&page=3#inventory",
            scrollTop: 90,
            regions,
          },
        },
      })
    );

    expect(consumeWorkspaceScrollRegions()).toEqual(regions);
    expect(consumeWorkspaceScrollRegions()).toBeNull();
  });

  it.each(["button-back", "button-back-to-stock-query", "button-sp-back"])(
    "upgrades legacy ERP Back control %s to exact browser history",
    (testId) => {
      window.history.pushState({}, "", "/closing-stock/12?name=GROUP-A");
      const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
      const button = document.createElement("button");
      button.dataset.testid = testId;
      document.body.appendChild(button);

      const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
      button.dispatchEvent(click);

      expect(click.defaultPrevented).toBe(true);
      expect(back).toHaveBeenCalledTimes(1);
    }
  );

  it("does not invent a previous ERP page for a direct entry", () => {
    expect(canGoBackToPreviousErpLocation()).toBe(false);
    expect(goBackToPreviousErpLocation()).toBe(false);
  });

  it("does not consume tracked ERP history on Factory or Properties paths", () => {
    window.history.pushState({}, "", "/factory/daybook");
    expect(canGoBackToPreviousErpLocation()).toBe(false);

    window.history.replaceState(window.history.state, "", "/properties/units");
    expect(canGoBackToPreviousErpLocation()).toBe(false);
  });
  it("returns to the actual Factory origin, preserving query and hash", () => {
    cleanup?.();
    window.history.replaceState({}, "", "/factory/invoicing?tab=pending#row-42");
    cleanup = installErpNavigationHistory("user:company");
    main.scrollTop = 325;
    window.history.pushState({}, "", "/factory/invoices/42");
    window.history.pushState({}, "", "/factory/invoices/42/verify");
    expect(window.history.state.__erpNavigation).toMatchObject({
      mode: "factory",
      from: "/factory/invoices/42",
    });
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    expect(goBackToPreviousErpLocation()).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("links an ERP-to-Factory switch inside one company session", () => {
    cleanup?.();
    cleanup = installErpNavigationHistory("user:company");
    window.history.pushState({}, "", "/factory/daybook");
    expect(canGoBackToPreviousErpLocation()).toBe(true);
    expect(window.history.state.__erpNavigation.from).toBe("/stock?tab=items&page=3#inventory");
    window.history.pushState({}, "", "/factory/invoices");
    expect(canGoBackToPreviousErpLocation()).toBe(true);
  });

  it("invalidates old history after a company switch or fresh installation", () => {
    cleanup?.();
    cleanup = installErpNavigationHistory("user:company-a");
    window.history.pushState({}, "", "/stock-query/77");
    const previousState = window.history.state;
    expect(canGoBackToPreviousErpLocation()).toBe(true);
    cleanup();
    cleanup = installErpNavigationHistory("user:company-b");
    expect(canGoBackToPreviousErpLocation()).toBe(false);
    window.dispatchEvent(new PopStateEvent("popstate", { state: previousState }));
    expect(consumeErpScrollRestore()).toBeNull();
  });

  it("upgrades Factory Back controls to the same history action", () => {
    cleanup?.();
    window.history.replaceState({}, "", "/factory/daybook?date=2026-11-25");
    cleanup = installErpNavigationHistory("user:company");
    window.history.pushState({}, "", "/factory/voucher/42");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const button = document.createElement("button");
    button.dataset.testid = "button-back";
    document.body.appendChild(button);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    expect(back).toHaveBeenCalledTimes(1);
  });
});
