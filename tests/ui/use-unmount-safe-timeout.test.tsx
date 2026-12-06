import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUnmountSafeTimeout } from "@/hooks/use-unmount-safe-timeout";

describe("useUnmountSafeTimeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("runs a scheduled callback while the component is mounted", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useUnmountSafeTimeout());
    result.current(fn, 200);
    vi.advanceTimersByTime(199);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("drops every pending callback when the component unmounts", () => {
    const blur = vi.fn();
    const focus = vi.fn();
    const { result, unmount } = renderHook(() => useUnmountSafeTimeout());
    result.current(blur, 200);
    result.current(focus, 50);
    unmount();
    vi.advanceTimersByTime(1000);
    expect(blur).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
  });

  it("returns the same scheduler across renders", () => {
    const { result, rerender } = renderHook(() => useUnmountSafeTimeout());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
