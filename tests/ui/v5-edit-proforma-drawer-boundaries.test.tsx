import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useEditProformaV5DrawerState,
  type ArticleRow,
} from "@/pages/factory/stock-allocation-v5-proforma/useEditProformaV5DrawerState";
import type { ProformaData } from "@/pages/factory/stock-allocation-v5-proforma/useEditProformaV5DrawerStateTypes";
import * as requests from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

const proforma: ProformaData = {
  id: 9,
  companyId: 1,
  customerId: 5,
  name: "PF 9",
  destination: "Mali",
  isActive: true,
  lines: [{ id: 17, articleCode: "A", productName: "Shirts", quantity: 2, pricePerBale: "14", weightPerBaleKg: "45" }],
};
const products = [
  { id: 1, code: "a", articleCode: "A", weightPerBaleKg: "45", sellingPrice: "20", productionPrice: "11" },
  { id: 2, code: "B", articleCode: null, weightPerBaleKg: "20", sellingPrice: "30", productionPrice: "12" },
];
const rows: ArticleRow[] = ["A", "B", "C"].map((articleCode) => ({
  articleCode,
  productName: articleCode === "A" ? "Shirts" : articleCode,
  stockAvailable: 5,
  totalLoaded: 0,
  expectedToLoad: 0,
  freeToPromise: 5,
}));
function mount(open = true, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const props = { open, proformaId: 9, articleRows: rows, onClose: vi.fn(), onSuccess: vi.fn() };
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook((p) => useEditProformaV5DrawerState(p), { wrapper, initialProps: props });
  return { ...hook, client, props };
}

describe("V5 edit drawer request boundaries", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/factory/customer-proformas/9") return Response.json(proforma);
      if (url === API.factory.baleProducts.path) return Response.json(products);
      if (url.startsWith("/api/factory/customer-price-lists/5?"))
        return Response.json([{ article_code: "B", price_per_bale: "35" }]);
      throw new Error("Unexpected request: " + url);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    requests.queryClient.clear();
  });

  it("retains stored line prices, applies explicit catalog prices and resets on close", async () => {
    const { result, props, rerender } = mount();
    await waitFor(() => expect(result.current.prices.B).toBe("35"));
    expect(result.current.prices.A).toBe("14");
    act(() => result.current.applyCatalogProductionPrice());
    expect(result.current.prices).toMatchObject({ A: "11", B: "12" });
    expect(result.current.appliedPrice).toBe("prod");
    act(() => result.current.applyCatalogSellingPrice());
    expect(result.current.prices).toMatchObject({ A: "20", B: "30" });
    expect(result.current.appliedPrice).toBe("sell");
    rerender({ ...props, open: false });
    expect(result.current.appliedPrice).toBeNull();
    rerender(props);
    await waitFor(() => expect(result.current.prices.A).toBe("14"));
    expect(result.current.quantities.A).toBe("2");
  });

  it("refuses a save before the proforma is loaded or when the destination is missing", async () => {
    const post = vi.spyOn(requests, "apiRequest");
    const first = mount(false);
    await act(async () => {
      await expect(first.result.current.saveMutation.mutateAsync()).rejects.toThrow("still loading");
    });
    first.unmount();
    const { result } = mount();
    await waitFor(() => expect(result.current.initialized).toBe(true));
    act(() => result.current.setDestination(" "));
    await act(async () => {
      await expect(result.current.saveMutation.mutateAsync()).rejects.toThrow("Select a destination");
    });
    expect(post).not.toHaveBeenCalled();
  });

  it("sends the trimmed header and line changes in one request, then invalidates the proforma after keyboard save", async () => {
    const post = vi.spyOn(requests, "apiRequest").mockResolvedValue(Response.json({ ok: true }));
    const { result, props, client } = mount(true, requests.queryClient);
    await waitFor(() => expect(result.current.prices.B).toBe("35"));
    client.setQueryData(["/api/factory/customer-proformas/list"], []);
    client.setQueryData([123], []);
    act(() => {
      result.current.setProformaName(" Revised ");
      result.current.setQuantities({ A: "3", B: "2" });
    });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(props.onSuccess).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("PUT", "/api/factory/customer-proformas/9", {
      name: "Revised",
      destination: "Mali",
      isActive: true,
      lines: {
        create: [expect.objectContaining({ articleCode: "B", quantity: 2, pricePerBale: "35" })],
        update: [expect.objectContaining({ id: 17, quantity: 3, pricePerBale: "14" })],
        remove: [],
      },
    });
    expect(client.getQueryState(["/api/factory/customer-proformas/list"])?.isInvalidated).toBe(true);
    expect(client.getQueryState([123])?.isInvalidated).toBe(false);
  });

  it("exposes errors from all three failed data requests", async () => {
    const fetchSpy = vi.mocked(fetch);
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/factory/customer-proformas/9") return Response.json(proforma);
      return Response.json({}, { status: 503 });
    });
    const first = mount();
    await waitFor(() => expect(first.result.current.productsQuery.isError).toBe(true));
    await waitFor(() => expect(first.result.current.customerPriceListQuery.isError).toBe(true));
    first.unmount();
    fetchSpy.mockResolvedValue(Response.json({}, { status: 503 }));
    const second = mount();
    await waitFor(() => expect(second.result.current.proformaQuery.isError).toBe(true));
    expect(second.result.current.initialized).toBe(false);
  });
});
