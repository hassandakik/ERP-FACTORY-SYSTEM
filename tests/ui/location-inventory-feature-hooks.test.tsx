import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { LocationContext } from "@/contexts/LocationContext";
import { useLocationSelection, useLocationStockFilters } from "@/pages/location-inventory/useLocationBrowseState";
import { useWhatsappGroupDialog } from "@/pages/location-inventory/useWhatsappGroupDialog";
import { useRenameLocationDialog } from "@/pages/location-inventory/RenameLocationDialog";
import { useDeleteLocationDialog } from "@/pages/location-inventory/useLocationConfirmDialogs";
import type { InventoryLocation, StockGroupSummary } from "@/pages/location-inventory/locationInventoryTypes";
import { installFakeApi } from "./fakeApi";

const WAREHOUSE: InventoryLocation = {
  id: 5,
  code: "WH",
  name: "Warehouse A",
  city: null,
  state: null,
  country: null,
  supplierPartnerPayableDeductionPerQty: "1.50",
  whatsappGroupChatId: "chat-1",
  whatsappGroupName: "Stock Team",
  whatsappStockReportsEnabled: false,
};

const FRUIT: StockGroupSummary = {
  groupId: 1,
  groupCode: "FR",
  groupName: "Fruit",
  totalQuantity: 0,
  totalValue: 0,
  averageRate: 0,
  itemCount: 0,
  items: [],
};

function makeWrapper(setSelectedLocation = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <LocationContext.Provider value={{ selectedLocation: null, setSelectedLocation }}>
          {children}
        </LocationContext.Provider>
      </QueryClientProvider>
    );
  };
}

function useBrowse(companyId: number | undefined) {
  const filters = useLocationStockFilters();
  const selection = useLocationSelection(companyId, filters);
  return { filters, selection };
}

describe("Location Inventory feature hooks (explicit boundaries)", () => {
  it("selection: opening a location clears group/item browsing, the breadcrumb keeps the group filters", () => {
    const setSelectedLocation = vi.fn();
    const { result } = renderHook(() => useBrowse(1), { wrapper: makeWrapper(setSelectedLocation) });

    act(() => {
      result.current.filters.setGroupSearchTerm("fru");
      result.current.filters.setGroupCategoryFilter("3");
      result.current.filters.setItemSearchTerm("app");
      result.current.selection.selectLocation(WAREHOUSE);
    });
    expect(result.current.selection.location).toEqual(WAREHOUSE);
    expect(result.current.filters.groupSearchTerm).toBe("");
    expect(result.current.filters.groupCategoryFilter).toBe("");
    expect(setSelectedLocation).toHaveBeenLastCalledWith(WAREHOUSE);

    act(() => {
      result.current.filters.setGroupSearchTerm("fru");
      result.current.selection.setGroup(FRUIT);
      result.current.filters.setItemSearchTerm("app");
    });
    act(() => result.current.selection.backToLocation());
    expect(result.current.selection.group).toBeNull();
    expect(result.current.filters.itemSearchTerm).toBe("");
    expect(result.current.filters.groupSearchTerm).toBe("fru");
  });

  it("selection: a server update replaces only the open location, and a delete keeps the filters", () => {
    const { result } = renderHook(() => useBrowse(1), { wrapper: makeWrapper() });
    act(() => result.current.selection.selectLocation(WAREHOUSE));

    act(() => result.current.selection.replaceLocation({ ...WAREHOUSE, id: 99, name: "Other" }));
    expect(result.current.selection.location?.name).toBe("Warehouse A");
    act(() => result.current.selection.replaceLocation({ ...WAREHOUSE, name: "Renamed" }));
    expect(result.current.selection.location?.name).toBe("Renamed");

    act(() => result.current.filters.setGroupSearchTerm("keep"));
    act(() => result.current.selection.clearLocation());
    expect(result.current.selection.location).toBeNull();
    expect(result.current.filters.groupSearchTerm).toBe("keep");
  });

  it("selection: a company switch closes the location and clears the searches", () => {
    const { result, rerender } = renderHook(({ companyId }) => useBrowse(companyId), {
      wrapper: makeWrapper(),
      initialProps: { companyId: 1 },
    });
    act(() => {
      result.current.selection.selectLocation(WAREHOUSE);
      result.current.selection.setLocationSearchTerm("ware");
      result.current.filters.setGroupCategoryFilter("4");
    });
    rerender({ companyId: 2 });
    expect(result.current.selection.location).toBeNull();
    expect(result.current.selection.locationSearchTerm).toBe("");
    // The category filter is not part of the company reset.
    expect(result.current.filters.groupCategoryFilter).toBe("4");
  });

  it("WhatsApp dialog reads groups only when allowed, presets the linked group and saves the chosen one", async () => {
    const api = installFakeApi();
    api.get("/api/location-inventory/whatsapp/groups", [
      { id: "chat-1", name: "Stock Team", type: "group" },
      { id: "chat-2", name: "Managers", type: "group" },
    ]);
    api.put("/api/locations/:id/whatsapp-settings", (request) => ({
      ...WAREHOUSE,
      whatsappGroupChatId: (request.body as { whatsappGroupChatId: string }).whatsappGroupChatId,
      whatsappGroupName: "Managers",
      whatsappStockReportsEnabled: true,
    }));
    const onUpdated = vi.fn();

    const denied = renderHook(() => useWhatsappGroupDialog(false, onUpdated), { wrapper: makeWrapper() });
    act(() => denied.result.current.open(WAREHOUSE));
    expect(denied.result.current.dialogProps.open).toBe(true);
    expect(api.callsTo("GET", "/api/location-inventory/whatsapp/groups")).toHaveLength(0);

    const { result } = renderHook(() => useWhatsappGroupDialog(true, onUpdated), { wrapper: makeWrapper() });
    const stop = vi.fn();
    act(() => result.current.open(WAREHOUSE, { stopPropagation: stop }));
    expect(stop).toHaveBeenCalled();
    expect(result.current.dialogProps.selectedId).toBe("chat-1");
    // Linked but reports disabled on the server: the switch starts off.
    expect(result.current.dialogProps.enabled).toBe(false);
    await waitFor(() => expect(result.current.dialogProps.chats.rows).toHaveLength(2));
    expect(result.current.dialogProps.selectedName).toBe("Stock Team");

    act(() => result.current.dialogProps.setSearch("man"));
    expect(result.current.dialogProps.chats.rows.map((chat) => chat.id)).toEqual(["chat-2"]);
    act(() => {
      result.current.dialogProps.setSelectedId("chat-2");
      result.current.dialogProps.setEnabled(true);
    });
    await act(async () => {
      await result.current.dialogProps.onSave();
    });
    await waitFor(() => expect(result.current.dialogProps.open).toBe(false));
    expect(api.callsTo("PUT", "/api/locations/5/whatsapp-settings")[0].body).toEqual({
      whatsappGroupChatId: "chat-2",
      enabled: true,
    });
    expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({ id: 5, whatsappGroupChatId: "chat-2" }));
  });

  it("rename dialog presets the name and deduction and PATCHes both", async () => {
    const api = installFakeApi();
    api.patch("/api/locations/:id", (request) => ({ ...WAREHOUSE, ...(request.body as object) }));
    const onUpdated = vi.fn();
    const { result } = renderHook(() => useRenameLocationDialog(onUpdated), { wrapper: makeWrapper() });

    act(() => result.current.open(WAREHOUSE));
    expect(result.current.dialogProps.values).toEqual({ name: "Warehouse A", deduction: "1.5" });
    await act(async () => {
      await result.current.dialogProps.onSave({ name: "Main Warehouse", deduction: "1.5" });
    });
    await waitFor(() => expect(result.current.dialogProps.open).toBe(false));
    expect(api.callsTo("PATCH", "/api/locations/5")[0].body).toEqual({
      name: "Main Warehouse",
      supplierPartnerPayableDeductionPerQty: 1.5,
    });
    expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({ name: "Main Warehouse" }));
  });

  it("delete dialog deletes the open location and then closes it", async () => {
    const api = installFakeApi();
    api.delete("/api/locations/:id", { ok: true });
    const clearLocation = vi.fn();
    const { result } = renderHook(() => useDeleteLocationDialog({ location: WAREHOUSE, clearLocation }), {
      wrapper: makeWrapper(),
    });

    act(() => result.current.open());
    expect(result.current.dialogProps).toMatchObject({ open: true, locationName: "Warehouse A" });
    act(() => result.current.dialogProps.onConfirm());
    await waitFor(() => expect(result.current.dialogProps.open).toBe(false));
    expect(api.callsTo("DELETE", "/api/locations/5")).toHaveLength(1);
    expect(clearLocation).toHaveBeenCalledTimes(1);
    expect(result.current.dialogProps.busy).toBe(false);
  });
});
