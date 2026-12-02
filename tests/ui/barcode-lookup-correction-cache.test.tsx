import React, { type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ modeApiRequest: vi.fn(), toast: vi.fn() }));

vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => "factory" }));
vi.mock("@/lib/factoryApi", () => ({ getApiRequest: () => harness.modeApiRequest }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({ allowed: true, reason: null }),
}));
vi.mock("@/hooks/use-admin-override", () => ({
  useAdminOverride: () => ({ wrapAdminAction: (action: () => void) => action(), AdminDialog: () => null }),
}));

import { useBarcodeLookupModel } from "@/pages/barcodelookup/useBarcodeLookupModel";

const referencePayload = {
  labelPrint: { id: 1, referenceNumber: "REF210820", articleCode: "HMD10022", approxWeightKg: "25" },
  product: { id: 2825, name: "Men Mix Pant Creme 25KG", code: "HMD10022", articleCode: "HMD10022" },
  baleInfo: {
    id: 12,
    baleCode: "B12",
    status: "LOADING",
    weightKg: "25",
    costPerKg: "2",
    totalCost: "50",
    productName: "Men Mix Pant Creme 25KG",
    grade: "A",
    stockEntryDate: "2026-12-01",
    pressedAt: null,
    finalizedAt: null,
    workerName: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
    deletedAt: null,
  },
  locationInfo: { id: 142, name: "Yard", city: null, state: null },
  pressingBatch: null,
  mixBatch: null,
  containers_used: [],
  loadedOnOrder: {
    orderId: 99,
    invoiceNumber: null,
    orderDate: "2026-12-01",
    status: "LOADING",
    containerNumber: "CONTAINER99",
    shippingCompany: null,
    containerNotes: null,
    destination: null,
    bookingInfo: null,
    canViewBookingInfo: false,
    loadingStartedAt: "2026-12-01T10:00:00.000Z",
    loadingFinalizedAt: null,
    grandTotal: "50",
    totalQtyBales: 1,
    customerName: "Customer",
    priceUsed: "50",
    baleWeight: "25",
    scannedBy: null,
  },
  auditHistory: [],
};

// These are the actual URL and segmented key shapes used by stock/history views.
const affectedKeys = [
  ["/api/factory/location-inventory/142", 7],
  ["/api/factory/location-inventory/142/available", 7],
  ["/api/factory/bale-product-history", 7, "2825", "142", "2026", "all"],
  ["/api/factory/bale-product-history", 7, "2825", "142", "2026", "12"],
  ["/api/factory/bale-product-history", "2825", "142", "2026"],
  ["/api/factory/bales", 7],
  ["/api/factory/customer-orders", 99],
  ["/api/factory/customer-orders/loading-list?status=LOADING", 7],
  ["/api/factory/v5/location-summary", 7],
] as const;
const unrelatedKeys = [
  ["/api/factory/bale-products", 7],
  ["/api/factory/location-inventory-extra/142", 7],
] as const;

const corrections = [
  {
    name: "releasing a bale from loading",
    method: "POST",
    path: "/api/factory/bales/12/release-from-loading",
    run: (model: ReturnType<typeof useBarcodeLookupModel>) => model.returnToStockMutation.mutateAsync(12),
  },
  {
    name: "deleting a bale",
    method: "DELETE",
    path: "/api/lookup/reference/REF210820/delete-everywhere",
    run: (model: ReturnType<typeof useBarcodeLookupModel>) => model.deleteBaleMutation.mutateAsync("REF210820"),
  },
  {
    name: "changing a bale's linked product",
    method: "PATCH",
    path: "/api/lookup/reference/REF210820/change-product",
    run: (model: ReturnType<typeof useBarcodeLookupModel>) =>
      model.changeProductMutation.mutateAsync({ refNum: "REF210820", newProductId: 2826 }),
  },
] as const;

describe("barcode correction cache refresh", () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/factory/barcode-lookup");
    client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          staleTime: Infinity,
          queryFn: ({ queryKey }) => {
            throw new Error(`Unexpected query: ${JSON.stringify(queryKey)}`);
          },
        },
        mutations: { retry: false },
      },
    });
    client.setQueryData(["/api/auth/me"], { role: "Admin" });
    for (const key of [...affectedKeys, ...unrelatedKeys]) client.setQueryData(key, { snapshot: "before correction" });
  });

  afterEach(() => client.clear());

  function renderModel() {
    return renderHook(() => useBarcodeLookupModel(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
  }

  it.each(corrections)("invalidates stock and history after $name", async ({ method, path, run }) => {
    harness.modeApiRequest.mockImplementation(async (requestMethod: string, requestPath: string) => {
      if (requestMethod === "GET" && requestPath === "/api/lookup/reference/REF210820") {
        return Response.json(referencePayload);
      }
      if (requestMethod === method && requestPath === path) return Response.json({});
      throw new Error(`Unexpected request: ${requestMethod} ${requestPath}`);
    });
    const { result } = renderModel();
    await act(async () => {
      await result.current.referenceLookup.mutateAsync("REF210820");
    });
    await waitFor(() => expect(result.current.referenceResult?.baleInfo?.id).toBe(12));

    await act(async () => {
      await run(result.current);
    });

    for (const key of affectedKeys) {
      expect(client.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(true);
    }
    for (const key of unrelatedKeys) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });

  it.each(corrections)("keeps stock and history cached when $name fails", async ({ method, path, run }) => {
    harness.modeApiRequest.mockImplementation(async (requestMethod: string, requestPath: string) => {
      if (requestMethod === "GET" && requestPath === "/api/lookup/reference/REF210820") {
        return Response.json(referencePayload);
      }
      if (requestMethod === method && requestPath === path)
        return Response.json({ message: "Correction rejected" }, { status: 409 });
      throw new Error(`Unexpected request: ${requestMethod} ${requestPath}`);
    });
    const { result } = renderModel();
    await act(async () => {
      await result.current.referenceLookup.mutateAsync("REF210820");
    });
    await waitFor(() => expect(result.current.referenceResult?.baleInfo?.id).toBe(12));

    await act(async () => {
      await expect(run(result.current)).rejects.toThrow("Correction rejected");
    });

    for (const key of [...affectedKeys, ...unrelatedKeys]) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });

  it("refreshes a no-label bale by its successful lookup reference after release", async () => {
    let released = false;
    harness.modeApiRequest.mockImplementation(async (method: string, path: string) => {
      if (method === "GET" && path === "/api/lookup/reference/REF210820") {
        return Response.json({
          ...referencePayload,
          labelPrint: null,
          baleInfo: { ...referencePayload.baleInfo, status: released ? "IN_STOCK" : "LOADING" },
          loadedOnOrder: released ? null : referencePayload.loadedOnOrder,
        });
      }
      if (method === "POST" && path === "/api/factory/bales/12/release-from-loading") {
        released = true;
        return Response.json({});
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    const { result } = renderModel();
    await act(async () => {
      await result.current.referenceLookup.mutateAsync("REF210820");
    });
    await waitFor(() => expect(result.current.referenceResult?.baleInfo?.status).toBe("LOADING"));
    // Editing the input is not a new lookup; refresh the reference that produced the displayed bale.
    act(() => result.current.setSearchValue("REF999999"));

    await act(async () => {
      await result.current.returnToStockMutation.mutateAsync(12);
    });

    await waitFor(() => expect(result.current.referenceResult?.baleInfo?.status).toBe("IN_STOCK"));
    expect(result.current.referenceResult?.loadedOnOrder).toBeNull();
    expect(result.current.searchValue).toBe("REF999999");
  });
});
