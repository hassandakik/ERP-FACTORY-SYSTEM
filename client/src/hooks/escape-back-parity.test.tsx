import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGlobalScrollKeys } from "@/app/useGlobalScrollKeys";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { useEscapeBack } from "./use-escape-back";

let cleanupHistory: (() => void) | null = null;

beforeEach(() => {
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/daybook?date=2026-08-10&tab=vouchers");

  const main = document.createElement("div");
  main.id = "main-content";
  document.body.appendChild(main);

  cleanupHistory = installErpNavigationHistory();
  window.history.pushState({}, "", "/voucher-detail/123?from=daybook");
});

afterEach(() => {
  cleanup();
  cleanupHistory?.();
  cleanupHistory = null;
  document.body.innerHTML = "";
  delete window.__escBackGuard;
  vi.restoreAllMocks();
});

describe("Escape / Back parity", () => {
  it("closes an inline layer before navigating ERP history", () => {
    const layer = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    renderHook(() => useEscapeBack(layer, { priority: "layer" }));

    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(layer).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it("does not reorder mounted handlers when their callback changes", () => {
    const first = vi.fn();
    const second = vi.fn();
    const replacement = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    // No tracked ERP history for this directly opened page.
    window.history.replaceState({}, "", "/factory/test");
    const initial = renderHook(({ callback }) => useEscapeBack(callback), { initialProps: { callback: first } });
    renderHook(() => useEscapeBack(second));
    initial.rerender({ callback: replacement });

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(replacement).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  it("lets the app confirmation guard handle Escape before ERP history", () => {
    const app = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    window.__escBackGuard = () => true;
    renderHook(() => useEscapeBack(app, { priority: "app" }));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(app).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
    delete window.__escBackGuard;
  });

  it("ignores key repeat so holding Escape does not navigate multiple times", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    renderHook(() => useEscapeBack(vi.fn()));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", repeat: true, bubbles: true }));
    expect(back).not.toHaveBeenCalled();
  });

  it("uses exact ERP history before a page-specific Escape fallback", () => {
    const fallback = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    renderHook(() => useEscapeBack(fallback));

    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    expect(fallback).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
  });

  it("keeps open overlays ahead of ERP Back", () => {
    const fallback = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const dialog = document.createElement("div");
    dialog.dataset.state = "open";
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);

    renderHook(() => useEscapeBack(fallback));

    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );

    expect(back).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
  });

  it("keeps app-level Escape on exact ERP Back even with a focused input", () => {
    const handleGoBack = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    renderHook(() => {
      useEscapeBack(handleGoBack);
      useGlobalScrollKeys(handleGoBack);
    });

    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    expect(handleGoBack).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
  });
});
