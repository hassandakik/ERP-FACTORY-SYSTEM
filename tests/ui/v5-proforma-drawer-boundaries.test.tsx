import React from "react";
import { defined } from "@shared/defined";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateProformaV5DetailsForm } from "@/pages/factory/stock-allocation-v5-proforma/CreateProformaV5DetailsForm";
import { CreateProformaV5DrawerSectionContent } from "@/pages/factory/stock-allocation-v5-proforma/CreateProformaV5DrawerSectionContent";
import { useCreateProformaV5DrawerState } from "@/pages/factory/stock-allocation-v5-proforma/useCreateProformaV5DrawerState";
import type { ArticleRow, BaleProduct } from "@/pages/factory/createproformav5drawer/types";
import { API } from "@/lib/api/endpoints";
import * as requests from "@/lib/queryClient";

const row = (articleCode: string, productName: string, currentStock: number, freeToPromise: number): ArticleRow => ({
  articleCode,
  productName,
  currentStock,
  freeToPromise,
  stockAvailable: currentStock,
  totalLoaded: 0,
  expectedToLoad: 0,
});
const rows = [
  row("A", "Shirts", 2, -1),
  row("B", "Trousers", 10, 0),
  { ...row("C", "Wipers", 4, 4), categoryName: "Wipers" },
  row("D", "Zero stock", 0, 0),
  { ...row("E", "Coats", 4, 4), categoryName: "Clothing" },
];
const products: BaleProduct[] = [
  { id: 1, code: "A", articleCode: "A", weightPerBaleKg: "45", sellingPrice: "20", productionPrice: "12" },
  { id: 2, code: "B", articleCode: "B", weightPerBaleKg: null, sellingPrice: "0", productionPrice: null },
];

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  const props = { open: true, onClose: vi.fn(), articleRows: rows, onSuccess: vi.fn() };
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useCreateProformaV5DrawerState(props), { wrapper });
  return { hook, client, props };
}

describe("V5 create proforma drawer boundaries", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === API.factory.customers.path) return Response.json([{ id: 5, legalName: "Customer Five" }]);
      if (url === API.factory.baleProducts.path) return Response.json(products);
      if (url.startsWith("/api/factory/customer-price-lists/")) return Response.json([]);
      throw new Error("Unexpected request: " + url);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("shows field errors and clears only the edited field; validates before posting", async () => {
    const { hook } = setup();
    const post = vi.spyOn(requests, "apiRequest");
    await waitFor(() => expect(hook.result.current.customersQuery.isSuccess).toBe(true));
    act(() => hook.result.current.handleSubmit());
    expect(post).not.toHaveBeenCalled();
    const view = render(<CreateProformaV5DetailsForm {...hook.result.current} />);
    expect(screen.getByText("Customer is required")).toBeInTheDocument();
    expect(screen.getByText("Proforma name is required")).toBeInTheDocument();
    expect(screen.getByText("Destination is required")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("input-v5-proforma-name"), { target: { value: "PF" } });
    view.rerender(<CreateProformaV5DetailsForm {...hook.result.current} />);
    expect(screen.queryByText("Proforma name is required")).not.toBeInTheDocument();
    expect(screen.getByText("Destination is required")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("input-v5-proforma-destination"), { target: { value: "Mali" } });
    view.rerender(<CreateProformaV5DetailsForm {...hook.result.current} />);
    expect(screen.queryByText("Destination is required")).not.toBeInTheDocument();
    act(() => {
      hook.result.current.setCustomerId("5");
      hook.result.current.setIsActive(false);
      hook.result.current.setSendToLoading(true);
    });
    view.rerender(<CreateProformaV5DetailsForm {...hook.result.current} />);
    expect(screen.getByText("Inactive")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("input-v5-container-count"), { target: { value: "2" } });
    expect(hook.result.current.containerNames).toEqual(["Container 1", "Container 2"]);
  });

  it("covers the loading option and customer selection using the rendered select", async () => {
    const { hook } = setup();
    const view = render(<CreateProformaV5DetailsForm {...hook.result.current} />);
    fireEvent.keyDown(screen.getByTestId("select-v5-proforma-customer"), { key: "ArrowDown" });
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
    await waitFor(() => expect(hook.result.current.customersQuery.isSuccess).toBe(true));
    view.rerender(<CreateProformaV5DetailsForm {...hook.result.current} />);
    fireEvent.click(await screen.findByRole("option", { name: "Customer Five" }));
    expect(hook.result.current.customerId).toBe("5");
  });

  it("renders negative, zero and positive availability, shortfalls, unit weights and prices", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    const props = { open: true, onClose: vi.fn(), articleRows: rows, onSuccess: vi.fn() };
    let state: ReturnType<typeof useCreateProformaV5DrawerState> | undefined;
    function Harness() {
      const model = useCreateProformaV5DrawerState(props);
      React.useLayoutEffect(() => {
        state = model;
      });
      return (
        <table>
          <CreateProformaV5DrawerSectionContent {...model} />
        </table>
      );
    }
    render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(defined(state, "rendered drawer").productsQuery.isSuccess).toBe(true));
    act(() => {
      defined(state, "rendered drawer").setShowZeroItems(true);
      defined(state, "rendered drawer").setShowGarbageWipers(true);
      defined(state, "rendered drawer").setSendToLoading(true);
      defined(state, "rendered drawer").setContainerCount("2");
      defined(state, "rendered drawer").setQuantities({ A: "2", B: "1", C: "bad", D: "1" });
      defined(state, "rendered drawer").setErrors({ qty_D: "Invalid quantity" });
    });
    const a = within(screen.getByTestId("row-v5-create-A"));
    expect(a.getByText("short 2")).toBeInTheDocument();
    expect(a.getByText("90 kg")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-v5-create-D")).getByText("Invalid quantity")).toBeInTheDocument();
    fireEvent.click(a.getByTestId("button-v5-mode-kg-A"));
    fireEvent.change(a.getByTestId("input-v5-kgprice-A"), { target: { value: "2" } });
    expect(defined(state, "rendered drawer").kgPrices.A).toBe("2");
    fireEvent.click(a.getByTestId("button-v5-mode-bale-A"));
    fireEvent.change(a.getByTestId("input-v5-price-A"), { target: { value: "25" } });
    expect(defined(state, "rendered drawer").sellingPrices.A).toBe("25");
    const qty = a.getByTestId("input-v5-qty-A");
    fireEvent.focus(qty);
    fireEvent.keyDown(qty, { key: "ArrowDown" });
    expect(screen.getByTestId("input-v5-qty-B")).toHaveFocus();
    fireEvent.keyDown(screen.getByTestId("input-v5-qty-B"), { key: "ArrowUp" });
    expect(qty).toHaveFocus();
    fireEvent.keyDown(qty, { key: "Escape" });
    expect(qty).not.toHaveFocus();
    fireEvent.change(qty, { target: { value: "1" } });
    expect(defined(state, "rendered drawer").quantities.A).toBe("1");
  });

  it("applies catalog prices, manages container names and filters negative/zero inventory independently", async () => {
    const { hook } = setup();
    await waitFor(() => expect(hook.result.current.productsQuery.isSuccess).toBe(true));
    act(() => hook.result.current.applyCatalogProductionPrice());
    expect(hook.result.current.sellingPrices.A).toBe("12");
    act(() => hook.result.current.applyCatalogSellingPrice());
    expect(hook.result.current.sellingPrices.A).toBe("20");
    act(() => hook.result.current.addContainer());
    act(() => hook.result.current.updateContainerName(1, "Truck Two"));
    expect(hook.result.current.containerNames).toEqual(["Container 1", "Truck Two"]);
    act(() => hook.result.current.removeContainer(0));
    expect(hook.result.current.containerNames).toEqual(["Truck Two"]);
    act(() => hook.result.current.setShowNegativeOnly(true));
    expect(hook.result.current.visibleRows.map((r) => r.articleCode)).toEqual(["A"]);
    act(() => {
      hook.result.current.setArticleSearch("missing");
      hook.result.current.setCatalogFilter("Garbage");
    });
    expect(hook.result.current.visibleRows).toEqual([]);
    act(() => {
      hook.result.current.setArticleSearch("");
      hook.result.current.setCatalogFilter("__all__");
      hook.result.current.setShowNegativeOnly(false);
      hook.result.current.setShowZeroItems(true);
    });
    expect(hook.result.current.visibleRows.map((r) => r.articleCode)).toContain("D");
    expect(hook.result.current.visibleRows.map((r) => r.articleCode)).not.toContain("C");
  });

  it("submits positive lines only, with the correct weight pricing and container count", async () => {
    const { hook, props } = setup();
    const post = vi.spyOn(requests, "apiRequest").mockResolvedValue(Response.json({ id: 42 }));
    act(() => {
      hook.result.current.setCustomerId("5");
      hook.result.current.setProformaName(" PF ");
      hook.result.current.setDestination(" Mali ");
      hook.result.current.setSendToLoading(true);
      hook.result.current.setContainerCount("2");
    });
    await waitFor(() => expect(hook.result.current.customerPriceListQuery.isSuccess).toBe(true));
    act(() => {
      hook.result.current.setQuantities({ A: "-1", B: "bad" });
    });
    act(() => hook.result.current.handleSubmit());
    expect(hook.result.current.errors.qty_A).toBe("Cannot be negative");
    expect(hook.result.current.errors.qty_B).toBe("Must be a number");
    expect(post).not.toHaveBeenCalled();
    act(() => {
      hook.result.current.setQuantities({ A: "2", B: "1", C: "0" });
      hook.result.current.setPricingModes({ A: "per_kg" });
      hook.result.current.setKgPrices({ A: "1.5" });
      hook.result.current.setSellingPrices({ B: "40" });
    });
    fireEvent.keyDown(window, { ctrlKey: true, key: "s" });
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        "POST",
        "/api/factory/v5/proforma-with-loading",
        expect.objectContaining({
          name: "PF",
          destination: "Mali",
          sendToLoading: true,
          containerNames: ["Container 1", "Container 2"],
          lines: [
            expect.objectContaining({
              articleCode: "A",
              quantity: 2,
              pricePerBale: "0",
              pricingMode: "per_kg",
              pricePerKg: "1.5",
            }),
            expect.objectContaining({ articleCode: "B", quantity: 1, pricePerBale: "40", pricingMode: "per_bale" }),
          ],
        }),
      ),
    );
    await waitFor(() => expect(props.onSuccess).toHaveBeenCalledTimes(1));
  });
  it("shows the stock toolbar for independent filters and the loaded product catalog", async () => {
    const { hook } = setup();
    await waitFor(() => expect(hook.result.current.productsQuery.isSuccess).toBe(true));
    const base = { ...hook.result.current, zeroItemCount: 0, nonPositiveCount: 0, negativeCount: 0 };
    const view = render(<CreateProformaV5DetailsForm {...base} />);
    expect(screen.getByTestId("button-v5-apply-sell-price")).toBeInTheDocument();
    view.rerender(<CreateProformaV5DetailsForm {...base} nonPositiveCount={2} />);
    expect(screen.getByTestId("button-v5-hide-non-positive")).toBeInTheDocument();
    view.rerender(<CreateProformaV5DetailsForm {...base} negativeCount={1} />);
    expect(screen.getByTestId("button-v5-show-negative-only")).toBeInTheDocument();
  });

  it("filters category and search, rejects duplicate or invalid stock counts, and keeps zero rows opt-in", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const articleRows = [
      ...rows,
      row(" a ", "Duplicate", 8, 8),
      row("invalid", "Invalid", -1, -1),
      { ...row("missing", "Missing", 0, 0), currentStock: undefined },
    ];
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useCreateProformaV5DrawerState({ open: false, articleRows, onClose: vi.fn(), onSuccess: vi.fn() }),
      { wrapper },
    );
    expect(result.current.articleRows).toEqual(rows);
    act(() => {
      result.current.setHideNonPositive(true);
      result.current.setArticleSearch("coa");
      result.current.setCatalogFilter("Clothing");
    });
    expect(result.current.visibleRows.map((r) => r.articleCode)).toEqual(["E"]);
    act(() => {
      result.current.setArticleSearch("e");
      result.current.setCatalogFilter("__all__");
    });
    expect(result.current.visibleRows.map((r) => r.articleCode)).toContain("E");
    act(() => {
      result.current.setHideNonPositive(false);
      result.current.setArticleSearch("");
      result.current.setQuantities({ C: "2", A: "-2", D: "bad" });
    });
    expect(result.current.visibleRows.map((r) => r.articleCode)).toContain("C");
    expect(result.current.totalQty).toBe(2);
    expect(result.current.totalExpected).toBe(2);
    act(() => {
      result.current.setShowNegativeOnly(true);
      result.current.setArticleSearch("a");
      result.current.setCatalogFilter("__uncategorized__");
    });
    expect(result.current.visibleRows.map((r) => r.articleCode)).toEqual(["A"]);
  });
});
