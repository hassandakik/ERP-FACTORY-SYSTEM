import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useUpdateEffect } from "./use-update-effect";

describe("useUpdateEffect", () => {
  it("does not run on mount, so restored history state survives the first render", () => {
    const effect = vi.fn();
    renderHook(({ value }) => useUpdateEffect(effect, [value]), { initialProps: { value: 1 } });
    expect(effect).not.toHaveBeenCalled();
  });

  it("runs once per change of a watched value and not for unrelated rerenders", () => {
    const effect = vi.fn();
    const { rerender } = renderHook(({ value }: { value: number; other: string }) => useUpdateEffect(effect, [value]), {
      initialProps: { value: 1, other: "a" },
    });
    rerender({ value: 1, other: "b" });
    expect(effect).not.toHaveBeenCalled();
    rerender({ value: 2, other: "b" });
    expect(effect).toHaveBeenCalledTimes(1);
    rerender({ value: 2, other: "c" });
    expect(effect).toHaveBeenCalledTimes(1);
  });

  it("always calls the latest effect closure", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ value, effect }) => useUpdateEffect(effect, [value]), {
      initialProps: { value: 1, effect: first },
    });
    rerender({ value: 2, effect: second });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
