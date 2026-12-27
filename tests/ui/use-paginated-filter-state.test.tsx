import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearViewFields } from "@/lib/workspace-memory";
import { VisitContext } from "@/lib/workspace-visit";
import { persistFilters, readPersistedFilters, usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";

type TestFilters = {
  search: string;
  selectedIds: number[];
  includeArchived: boolean;
  period: {
    fromDate: string;
    toDate: string;
  };
};

const createFilters = (): TestFilters => ({
  search: "",
  selectedIds: [],
  includeArchived: false,
  period: { fromDate: "2026-08-01", toDate: "2026-08-18" },
});

describe("usePaginatedFilterState", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("returns to the first page whenever a filter changes", () => {
    const { result } = renderHook(() =>
      usePaginatedFilterState<TestFilters>({
        createInitialFilters: createFilters,
        storageKey: "filters:test",
      })
    );

    act(() => result.current.setPage(4));
    expect(result.current.page).toBe(4);

    act(() => result.current.setFilter("search", "PAY-101"));
    expect(result.current.filters.search).toBe("PAY-101");
    expect(result.current.page).toBe(1);

    act(() => result.current.setPage(3));
    act(() => result.current.updateFilters({ selectedIds: [4, 5], includeArchived: true }));
    expect(result.current.filters.selectedIds).toEqual([4, 5]);
    expect(result.current.page).toBe(1);
  });

  it("works without a storage key and never writes session storage", () => {
    const { result } = renderHook(() =>
      usePaginatedFilterState<TestFilters>({ createInitialFilters: createFilters, initialPage: 2 })
    );

    expect(result.current.page).toBe(2);
    act(() => result.current.updateFilters({ includeArchived: true }));
    expect(result.current.filters.includeArchived).toBe(true);
    expect(result.current.hasActiveFilters).toBe(true);
    expect(result.current.page).toBe(2);
    act(() => result.current.setFilters((current) => ({ ...current, search: "INV-7" })));
    expect(result.current.filters.search).toBe("INV-7");
    act(() => result.current.resetFilters());
    expect(result.current.hasActiveFilters).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it("persists filters for a remount and resets them intentionally", async () => {
    const first = renderHook(() =>
      usePaginatedFilterState<TestFilters>({
        createInitialFilters: createFilters,
        storageKey: "filters:persisted",
      })
    );

    act(() => first.result.current.setFilter("search", "supplier"));
    await waitFor(() => expect(sessionStorage.getItem("filters:persisted")).toContain("supplier"));
    first.unmount();

    const second = renderHook(() =>
      usePaginatedFilterState<TestFilters>({
        createInitialFilters: createFilters,
        storageKey: "filters:persisted",
      })
    );
    expect(second.result.current.filters.search).toBe("supplier");
    expect(second.result.current.hasActiveFilters).toBe(true);

    act(() => second.result.current.resetFilters());
    expect(second.result.current.filters).toEqual(createFilters());
    expect(second.result.current.hasActiveFilters).toBe(false);
  });

  it("isolates stored filters by scope key", async () => {
    const { result, rerender } = renderHook(
      ({ storageKey }) =>
        usePaginatedFilterState<TestFilters>({
          createInitialFilters: createFilters,
          storageKey,
        }),
      { initialProps: { storageKey: "filters:company-4" } }
    );

    act(() => result.current.setFilter("selectedIds", [4]));
    await waitFor(() => expect(sessionStorage.getItem("filters:company-4")).toContain("[4]"));

    rerender({ storageKey: "filters:company-5" });
    await waitFor(() => expect(result.current.filters.selectedIds).toEqual([]));
    act(() => result.current.setFilter("selectedIds", [5]));

    rerender({ storageKey: "filters:company-4" });
    await waitFor(() => expect(result.current.filters.selectedIds).toEqual([4]));
  });

  it("rejects corrupt or shape-incompatible stored values", () => {
    sessionStorage.setItem("filters:broken-json", "{");
    expect(readPersistedFilters("filters:broken-json", createFilters())).toEqual(createFilters());

    persistFilters("filters:wrong-shape", {
      search: 42,
      selectedIds: "4,5",
      includeArchived: "yes",
      period: { fromDate: false, toDate: "2026-08-31" },
    });
    expect(readPersistedFilters("filters:wrong-shape", createFilters())).toEqual({
      ...createFilters(),
      period: { fromDate: "2026-08-01", toDate: "2026-08-31" },
    });
  });

  describe("without a session key", () => {
    const list = (company: number | undefined, visit = "visit-1", viewKey = "orders") =>
      renderHook(
        ({ resetPageKey }: { resetPageKey: number | undefined }) =>
          usePaginatedFilterState<TestFilters>({ createInitialFilters: createFilters, viewKey, resetPageKey }),
        {
          initialProps: { resetPageKey: company },
          wrapper: ({ children }: { children: ReactNode }) => (
            <VisitContext.Provider value={visit}>{children}</VisitContext.Provider>
          ),
        }
      );
    afterEach(clearViewFields);

    it("returns to the same filters and page with Back, but not on a new visit or in another list", () => {
      const first = list(1);
      act(() => first.result.current.setFilter("search", "blue"));
      act(() => first.result.current.setPage(4));
      first.unmount();

      const back = list(1).result.current;
      expect([back.filters.search, back.page]).toEqual(["blue", 4]);
      for (const other of [list(1, "visit-2"), list(1, "visit-1", "returns")]) {
        expect([other.result.current.filters.search, other.result.current.page]).toEqual(["", 1]);
      }
      expect(sessionStorage).toHaveLength(0);
    });

    it("keeps the page while the company loads and starts again when it changes", () => {
      const view = list(undefined);
      act(() => view.result.current.setFilter("search", "blue"));
      act(() => view.result.current.setPage(3));
      view.rerender({ resetPageKey: 1 });
      expect(view.result.current.page).toBe(3);
      view.rerender({ resetPageKey: undefined });
      view.rerender({ resetPageKey: 1 });
      expect(view.result.current.page).toBe(3);
      view.rerender({ resetPageKey: 2 });
      expect([view.result.current.page, view.result.current.filters.search]).toEqual([1, "blue"]);
    });
  });
});
