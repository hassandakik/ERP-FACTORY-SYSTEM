import { act, renderHook, screen, waitFor } from "@testing-library/react";
import { useBalesHistorySummary } from "@/pages/factory/baleshistory/useBalesHistorySummary";
import { queryClient } from "@/lib/queryClient";
import * as mhdDisplay from "@/lib/factoryMhdDisplay";
import { baleRow, DRESS_GROUP, expandGroup, openHistory } from "./balesHistoryFixtures";

const day = "2026-12-01";
const previousDay = "2026-11-30";
const filters = {
  batchFilter: "all",
  statusFilter: "all",
  dateFilter: day,
  searchTerm: "",
  setExpandedGroups: vi.fn(),
  // No column rules: the overview cards read the same page as the table.
  columnRules: { state: { query: "", setQuery: vi.fn(), queryUrl: "" }, overviewItems: null, unfilteredTotal: null },
};

describe("Bale Explorer summary", () => {
  it("reuses a full page of groups without reading the rows on unrelated rerenders", () => {
    let statusReads = 0;
    const balesData = Array.from({ length: 100 }, (_, index) => {
      const row = baleRow(index + 1, { stockEntryDate: day });
      Object.defineProperty(row.bale, "status", {
        get() {
          statusReads++;
          return "IN_STOCK";
        },
      });
      return row;
    });
    const { result, rerender } = renderHook(() => useBalesHistorySummary({ ...filters, balesData }));
    const initial = result.current;
    expect(initial.totalBales).toBe(100);
    expect(initial.regularKg).toBe(4550);
    const readsAfterMount = statusReads;
    expect(readsAfterMount).toBeGreaterThan(0);
    for (let index = 0; index < 10; index++) rerender();
    expect(statusReads - readsAfterMount).toBe(0);
    expect(result.current.filtered).toBe(initial.filtered);
    expect(result.current.groupedFiltered).toBe(initial.groupedFiltered);
  });

  it("keeps the standard group order when expanding even with a saved MHD preference", async () => {
    const sort = vi.spyOn(mhdDisplay, "sortFactoryMhdRows");
    try {
      const page = openHistory({
        company: { companyType: "factory" },
        api: (api) =>
          api.get("/api/factory/mhd-view", {
            revision: 1,
            rows: [{ articleCode: "Wipers", itemName: "First by MHD", sortOrder: 1 }],
            products: [],
          }),
      });
      await screen.findByTestId(`row-group-${DRESS_GROUP}`);
      const firstGroup = () => screen.getAllByTestId(/^row-group-/)[0];
      expect(firstGroup()).toHaveTextContent("LADY DRESS");
      act(() => {
        queryClient.setQueryData(["/api/user-preferences"], { factoryMhdViewDefault: true });
      });
      await waitFor(() => expect(firstGroup()).toHaveTextContent("LADY DRESS"));
      sort.mockClear();
      await expandGroup(page, DRESS_GROUP);
      expect(await screen.findByTestId("row-bale-1")).toBeInTheDocument();
      expect(sort).not.toHaveBeenCalled();
      expect(firstGroup()).toHaveTextContent("LADY DRESS");
      act(() => {
        queryClient.setQueryData(["/api/user-preferences"], { factoryMhdViewDefault: false });
      });
      await waitFor(() => expect(firstGroup()).toHaveTextContent("LADY DRESS"));
    } finally {
      sort.mockRestore();
    }
  });

  it("updates display groups and daily totals independently across dates, filters and replacement rows", () => {
    const rows = [
      baleRow(1, {
        stockEntryDate: day,
        quantity: 2,
        weightKg: "3.5",
        mixBatchId: 7,
        category: "wiper",
        productName: "garbage",
      }),
      baleRow(2, { stockEntryDate: day, status: "SOLD", quantity: 4, weightKg: "9" }),
      baleRow(
        3,
        {
          stockEntryDate: null,
          createdAt: previousDay + "T12:00:00",
          weightKg: "12",
          category: null,
          productName: null,
        },
        { name: "Garbage bales" }
      ),
      baleRow(4, { stockEntryDate: day, status: "DELETED" }),
      baleRow(5, { stockEntryDate: day, status: "REMOVED" }),
    ];
    const initialProps = { ...filters, balesData: rows };
    const { result, rerender } = renderHook(useBalesHistorySummary, { initialProps });
    expect(result.current).toMatchObject({
      wipersQty: 2,
      wipersKg: 3.5,
      garbageQty: 0,
      regularQty: 0,
      totalBales: 6,
      totalWeight: 12.5,
    });
    expect(result.current.groupedFiltered[0]).toMatchObject({
      totalQty: 6,
      totalWeightKg: 12.5,
      rows: rows.slice(0, 2),
    });

    rerender({ ...initialProps, statusFilter: "SOLD" });
    expect(result.current).toMatchObject({ totalBales: 4, wipersKg: 3.5 });
    rerender({ ...initialProps, batchFilter: "7" });
    expect(result.current.filtered).toEqual([rows[0]]);

    rerender({ ...initialProps, searchTerm: "   " });
    expect(result.current.filtered).toEqual(rows.slice(0, 2));

    const searching = { ...initialProps, searchTerm: "  ref 3  " };
    rerender(searching);
    expect(result.current.filtered).toEqual([rows[2]]);
    expect(result.current.garbageQty).toBe(0);
    const crossDateGroups = result.current.groupedFiltered;
    rerender({ ...searching, searchTerm: "ref 3", dateFilter: previousDay });
    expect(result.current.groupedFiltered).toBe(crossDateGroups);
    expect(result.current).toMatchObject({ wipersQty: 0, garbageKg: 12, summaryDate: previousDay });

    rerender({ ...initialProps, balesData: [baleRow(6, { stockEntryDate: day, weightKg: "8" })] });
    expect(result.current).toMatchObject({ regularKg: 8, totalBales: 1, garbageQty: 0 });
  });
});
