// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAutosaveStatus } from "@/pages/supplierprofitcheck/useAutosaveStatus";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function start() {
  const hook = renderHook(() => useAutosaveStatus());
  return {
    ...hook,
    status: () => hook.result.current[0],
    set: (status: "saving" | "saved" | "error") => act(() => hook.result.current[1](status)),
    wait: (ms: number) => act(() => vi.advanceTimersByTime(ms)),
  };
}

describe("the autosave message", () => {
  it.each([
    ["saved", 2500],
    ["error", 3000],
  ] as const)("clears %s by itself", (result, ms) => {
    const hook = start();
    hook.set(result);
    hook.wait(ms - 1);
    expect(hook.status()).toBe(result);
    hook.wait(1);
    expect(hook.status()).toBe("idle");
  });

  it("keeps showing a new save that starts before the last result cleared", () => {
    const hook = start();
    hook.set("saved");
    hook.wait(2000);
    hook.set("saving");
    hook.wait(5000);
    expect(hook.status()).toBe("saving");
  });

  it("leaves no timer behind when the page is left, or when a save ends after that", () => {
    const hook = start();
    hook.set("error");
    expect(vi.getTimerCount()).toBe(1);
    hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
    hook.set("saved");
    expect(vi.getTimerCount()).toBe(0);
  });
});
