import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDebounce, useDebouncedState } from "@/hooks/use-debounce";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { useStockItemsFilters } from "@/pages/stockitems/useStockItemsFilters";

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("the shared typing delay", () => {
  let uninstall: (() => void) | undefined;
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/stock");
    uninstall = installErpNavigationHistory("user-1:company-1");
  });
  afterEach(() => {
    uninstall?.();
    vi.useRealTimers();
  });

  it("passes on only the last text, once typing has stopped for the delay", () => {
    const { result, rerender } = renderHook(({ text }) => useDebounce(text, 300), { initialProps: { text: "" } });
    rerender({ text: "a" });
    wait(200);
    rerender({ text: "ab" });
    wait(299);
    expect(result.current).toBe("");
    wait(1);
    expect(result.current).toBe("ab");
  });

  it("clears at once when asked, and an earlier wait does not bring the text back", () => {
    const { result, rerender } = renderHook(({ text }) => useDebouncedState(text, 300), {
      initialProps: { text: "shoes" },
    });
    rerender({ text: "shoes red" });
    wait(100);
    act(() => result.current[1](""));
    rerender({ text: "" });
    expect(result.current[0]).toBe("");
    wait(1000);
    expect(result.current[0]).toBe("");
  });

  it("keeps the stock items page and search when the screen is opened again, and starts over on a new filter", () => {
    const first = renderHook(() => useStockItemsFilters(1));
    act(() => first.result.current.setSearchTerm("shirt"));
    wait(300);
    expect(first.result.current.debouncedSearch).toBe("shirt");
    act(() => first.result.current.setCurrentPage(3));
    first.unmount();

    const { result } = renderHook(() => useStockItemsFilters(1));
    expect(result.current).toMatchObject({ debouncedSearch: "shirt", currentPage: 3 });
    wait(1000);
    expect(result.current.currentPage).toBe(3);
    act(() => result.current.setSelectedGroupFilter(5));
    expect(result.current.currentPage).toBe(1);
    act(() => result.current.setCurrentPage(2));
    act(() => result.current.setSearchTerm("shoe"));
    expect(result.current.currentPage).toBe(1);
  });
});
