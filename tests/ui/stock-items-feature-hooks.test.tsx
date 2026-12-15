import { defined } from "@shared/defined";
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { useDeleteStockItemsDialog } from "@/pages/stockitems/DeleteStockItemsDialog";
import { useAdjustStockDialog, useAssignCategoryDialog } from "@/pages/stockitems/StockItemFormDialogs";
import { useManageGradesDialog } from "@/pages/stockitems/useManageTaxonomyDialogs";
import { useStockItemSelection, useStockItemsPage } from "@/pages/stockitems/useStockItemsData";
import { useStockItemsFilters } from "@/pages/stockitems/useStockItemsFilters";
import type { StockItem } from "@/pages/stockitems/types";
import { getQueryFn } from "@/lib/queryClient";
import { installFakeApi } from "./fakeApi";

const APPLE: StockItem = {
  id: 1,
  code: "A1",
  name: "Apple",
  barcode: null,
  uom: "BL",
  stockGroupId: 1,
  gradeId: null,
  categoryId: null,
  sellingPrice: "1",
  active: true,
  companyId: 1,
};
const BANANA: StockItem = { ...APPLE, id: 2, code: "B1", name: "Banana" };
const CATEGORIES = [{ id: 3, name: "Summer", active: true }];
const LOCATIONS = [{ id: 5, code: "WH", name: "Warehouse" }];

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { queryFn: getQueryFn({ on401: "throw" }), retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function useList(companyId: number) {
  const filters = useStockItemsFilters(companyId);
  const page = useStockItemsPage(companyId, filters);
  const selection = useStockItemSelection(page.displayItems);
  return { filters, page, selection };
}

describe("Stock Items feature hooks (explicit boundaries)", () => {
  it("list: sends the filters to the server, maps aliases and selects within the page", async () => {
    const api = installFakeApi();
    api.get("/api/stock-items", { data: [APPLE, BANANA], page: 1, pageSize: 100, total: 2, totalPages: 1 });
    api.get("/api/stock-items/all-code-aliases", [
      { stockItemId: 1, aliasCode: "OLD-A" },
      { stockItemId: 1, aliasCode: "OLD-B" },
    ]);
    const { result } = renderHook(() => useList(41), { wrapper });

    await waitFor(() => expect(result.current.page.displayItems).toHaveLength(2));
    await waitFor(() => expect(result.current.page.aliasMap.get(1)).toEqual(["OLD-A", "OLD-B"]));
    expect(result.current.page).toMatchObject({ totalItems: 2, totalPages: 1, isError: false });

    act(() => {
      result.current.filters.setSelectedGroupFilter(7);
      result.current.filters.setSelectedCategoryFilter("none");
      result.current.filters.setSearchTerm("  app ");
    });
    await waitFor(() => {
      const last = defined(api.callsTo("GET", "/api/stock-items").at(-1), "...sTo('GET', '/api/stock-items').at(-1)");
      expect(Object.fromEntries(last.query)).toEqual({
        page: "1",
        pageSize: "100",
        search: "app",
        stockGroupId: "7",
        categoryId: "none",
      });
    });
    expect(result.current.filters.hasActiveFilters).toBe(true);

    act(() => result.current.selection.selectItem(2, true));
    expect(result.current.selection).toMatchObject({ selectedIds: [2], allPageSelected: false });
    act(() => result.current.selection.selectAll(true));
    expect(result.current.selection).toMatchObject({ selectedIds: [1, 2], allPageSelected: true });
    act(() => result.current.selection.clear());
    expect(result.current.selection.selectedIds).toEqual([]);
  });

  it("delete and assign-category dialogs send the checked ids and clear the selection", async () => {
    const api = installFakeApi();
    api.get("/api/stock-items", { data: [APPLE, BANANA], page: 1, pageSize: 100, total: 2, totalPages: 1 });
    api.get("/api/stock-items/all-code-aliases", []);
    api.post("/api/stock-items/bulk-delete", { ok: true });
    api.post("/api/stock-items/bulk-assign-category", { ok: true });
    const { result } = renderHook(
      () => {
        const list = useList(42);
        return {
          ...list,
          remove: useDeleteStockItemsDialog(list.selection),
          assign: useAssignCategoryDialog(list.selection, CATEGORIES),
        };
      },
      { wrapper }
    );
    await waitFor(() => expect(result.current.page.displayItems).toHaveLength(2));

    act(() => result.current.selection.selectAll(true));
    act(() => result.current.remove.open());
    expect(result.current.remove.dialogProps).toMatchObject({ open: true, count: 2 });
    act(() => result.current.remove.dialogProps.onConfirm());
    expect(result.current.remove.dialogProps.open).toBe(false);
    await waitFor(() => expect(result.current.selection.selectedIds).toEqual([]));
    expect(api.callsTo("POST", "/api/stock-items/bulk-delete")[0].body).toEqual({ ids: [1, 2] });

    act(() => result.current.selection.selectItem(1, true));
    act(() => result.current.assign.dialogProps.setPendingCategoryId("9"));
    act(() => result.current.assign.open());
    expect(result.current.assign.dialogProps).toMatchObject({ open: true, count: 1, pendingCategoryId: "" });
    act(() => result.current.assign.dialogProps.setPendingCategoryId("3"));
    act(() => result.current.assign.dialogProps.onAssign());
    await waitFor(() => expect(result.current.assign.dialogProps.open).toBe(false));
    expect(api.callsTo("POST", "/api/stock-items/bulk-assign-category")[0].body).toEqual({ ids: [1], categoryId: 3 });
    expect(result.current.selection.selectedIds).toEqual([]);
    expect(result.current.assign.dialogProps.pendingCategoryId).toBe("");
  });

  it("adjust dialog reads the full item list on open, refuses an incomplete form and resets after a save", async () => {
    const api = installFakeApi();
    api.get("/api/stock-items", [APPLE, BANANA]);
    api.post("/api/inventory/quick-adjust", { ok: true });
    const { result } = renderHook(() => useAdjustStockDialog(LOCATIONS), { wrapper });

    expect(api.callsTo("GET", "/api/stock-items")).toHaveLength(0);
    act(() => result.current.open());
    expect(result.current.dialogProps.open).toBe(true);
    await waitFor(() => expect(result.current.dialogProps.allStockItems).toHaveLength(2));

    act(() => result.current.dialogProps.submit());
    act(() => {
      result.current.dialogProps.setStockItemId("2");
      result.current.dialogProps.setLocationId("5");
      result.current.dialogProps.setQuantity("-1");
    });
    act(() => result.current.dialogProps.submit());
    expect(api.callsTo("POST", "/api/inventory/quick-adjust")).toHaveLength(0);

    act(() => {
      result.current.dialogProps.setQuantity("2.5");
      result.current.dialogProps.setType("subtract");
    });
    act(() => result.current.dialogProps.submit());
    await waitFor(() => expect(result.current.dialogProps.open).toBe(false));
    expect(api.callsTo("POST", "/api/inventory/quick-adjust")[0].body).toEqual({
      stockItemId: 2,
      locationId: 5,
      quantity: 2.5,
      type: "subtract",
    });
    expect(result.current.dialogProps.form).toEqual({ stockItemId: "", locationId: "", quantity: "", type: "add" });
  });

  it("grades dialog opens with a blank form and creates, renames and deletes grades", async () => {
    const api = installFakeApi();
    api.post("/api/stock-grades", { id: 8, name: "Grade B" });
    api.patch("/api/stock-grades/:id", { id: 2, name: "Grade AA" });
    api.delete("/api/stock-grades/:id", { ok: true });
    const grades = [{ id: 2, name: "Grade A", active: true }];
    const { result } = renderHook(() => useManageGradesDialog(grades), { wrapper });

    act(() => {
      result.current.dialogProps.setNewGradeName("stale");
      result.current.dialogProps.setEditingGradeId(2);
    });
    act(() => result.current.open());
    expect(result.current.dialogProps).toMatchObject({
      manageGradesOpen: true,
      newGradeName: "",
      editingGradeId: null,
      stockGrades: grades,
    });

    act(() => result.current.dialogProps.createGradeMutation.mutate("Grade B"));
    await waitFor(() => expect(api.callsTo("POST", "/api/stock-grades")).toHaveLength(1));
    expect(api.callsTo("POST", "/api/stock-grades")[0].body).toEqual({ name: "Grade B" });

    act(() => {
      result.current.dialogProps.setEditingGradeId(2);
      result.current.dialogProps.setEditingGradeName("Grade AA");
    });
    act(() => result.current.dialogProps.updateGradeMutation.mutate({ id: 2, name: "Grade AA" }));
    await waitFor(() => expect(result.current.dialogProps.editingGradeId).toBeNull());
    expect(api.callsTo("PATCH", "/api/stock-grades/2")[0].body).toEqual({ name: "Grade AA" });

    act(() => result.current.dialogProps.deleteGradeMutation.mutate(2));
    await waitFor(() => expect(api.callsTo("DELETE", "/api/stock-grades/2")).toHaveLength(1));
  });
});
