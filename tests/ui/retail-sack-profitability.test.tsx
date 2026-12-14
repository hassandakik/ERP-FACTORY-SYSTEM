import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TestUsdCurrencyProvider } from "./testCurrencyProvider";
import type { SackProfitMetrics, SackProfitReport } from "../../shared/retailSackProfitability";
import { RetailSackLocationInventory } from "../../client/src/pages/retail/RetailSackLocationInventory";
import RetailSackProfitability from "../../client/src/pages/retail/RetailSackProfitability";
import { activateCompanyCacheScope, beginCompanyCacheTransition } from "../../client/src/lib/companyCacheScope";
import { companyQueryKey } from "../../client/src/lib/companyQueryScope";

const mocks = vi.hoisted(() => ({
  company: {
    id: 7,
    role: "Admin",
    companyType: "retail",
    assignedLocationId: null as number | null,
  },
  get: vi.fn(),
  download: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: mocks.company }),
}));
vi.mock("../../client/src/pages/retail/retailInventoryTypes", () => ({
  getJson: mocks.get,
}));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.download }));
vi.mock("@/components/PageHeader", () => ({
  PageHeader: ({ title, children }: React.PropsWithChildren<{ title: string }>) => (
    <header>
      <h1>{title}</h1>
      {children}
    </header>
  ),
}));

const metrics: SackProfitMetrics = {
  originalQuantity: 10,
  soldQuantity: 4,
  remainingQuantity: 5,
  lostQuantity: 1,
  inTransitQuantity: 1,
  originalCost: "23.50",
  salesRevenue: "30.50",
  costOfGoodsSold: "9.40",
  grossProfit: "21.10",
  remainingCost: "11.75",
  lossCost: "2.35",
  sellThroughPct: "40.00",
  grossMarginPct: "69.18",
};
const group = { ...metrics, key: "21", label: "Kabir Textiles" };
const type = { ...metrics, key: "Cream", label: "Cream" };
const rows = ["SACK-A", "SACK-B"].map((sackReference, i) => ({
  ...metrics,
  sackReference,
  sackId: 31 + i,
  sackCode: "RT-" + i,
  supplierId: 21,
  supplierName: group.label,
  baleType: type.label,
  articleCode: "B1",
  importDate: "2026-11-05",
  status: "submitted" as const,
}));
const item = {
  ...metrics,
  sackId: 31,
  rowNumber: 1,
  name: "Navy cardigan",
  category: "Knitwear",
  sku: "CARD",
  barcode: "1100",
  locationId: 4,
  locationName: "Shop",
  sellingPrice: "10.00",
};
function fixture(url: string): SackProfitReport {
  const p = new URL(url, "https://erp.test").searchParams;
  return {
    currency: "USD",
    asOf: "2026-12-04T10:00:00Z",
    summary: metrics,
    rows: p.has("sackId") ? [rows[0]] : rows,
    suppliers: [group],
    baleTypes: [type],
    items: p.has("sackId") ? [item] : [],
    total: p.has("sackId") ? 1 : 2,
    nextOffset: null,
    itemTotal: p.has("sackId") ? 1 : 0,
    nextItemOffset: null,
  };
}
function mount(
  options: {
    inventory?: boolean;
    analytics?: boolean;
    excel?: boolean;
    cost?: boolean;
    margin?: boolean;
    transfer?: boolean;
    import?: boolean;
    search?: string;
  } = {}
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: async () => [] } },
  });
  client.setQueryData(companyQueryKey("/api/my-permissions", 7), [
    { featureKey: "act_transfer_stock", enabled: options.transfer ?? true },
    { featureKey: "act_import_data", enabled: options.import ?? true },
    { featureKey: "mod_analytics", enabled: options.analytics ?? true },
    { featureKey: "exp_excel", enabled: options.excel ?? true },
    { featureKey: "fld_cost_price", enabled: options.cost ?? true },
    { featureKey: "fld_profit_margin", enabled: options.margin ?? true },
  ]);
  window.history.replaceState(
    {},
    "",
    "/retail/inventory?sackReport=profitability&reportCompany=7" + (options.search ?? "")
  );
  const element = options.inventory ? (
    <RetailSackLocationInventory
      companyId={7}
      locations={[{ id: 4, code: "LOC", name: "Shop" }]}
      onBack={() => undefined}
    />
  ) : (
    <RetailSackProfitability basePath="/retail/inventory" />
  );
  const ui = render(element, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <TestUsdCurrencyProvider>{children}</TestUsdCurrencyProvider>
      </QueryClientProvider>
    ),
  });
  return { ...ui, client };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.company = {
    id: 7,
    companyType: "retail",
    role: "Admin",
    assignedLocationId: null,
  };
  activateCompanyCacheScope(7);
  mocks.get.mockImplementation(async (url: string) =>
    url === "/api/locations" ? [{ id: 4, name: "Shop" }] : fixture(url)
  );
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("Sack profitability reporting", () => {
  it("compares selected sacks and opens their item and location detail", async () => {
    mount();
    await screen.findByRole("table", { name: "Profit by sack" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select SACK-A for comparison" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select SACK-B for comparison" }));
    fireEvent.click(screen.getByRole("button", { name: "Compare selected (2)" }));
    await screen.findByText("Comparing 2 selected sacks");
    const table = await screen.findByRole("table", { name: "Profit by sack" });
    fireEvent.click(within(table).getByRole("button", { name: "SACK-A" }));
    const detail = await screen.findByRole("table", {
      name: "Profit by item and location",
    });
    expect(within(detail).getByText("Navy cardigan")).toBeTruthy();
    expect(within(detail).getByText(/Shop.*CARD.*1100/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "SACK-A profitability" })).toBeTruthy();
    expect(
      mocks.get.mock.calls.some(([url]) => String(url).includes("sackId=31") && !String(url).includes("sackIds="))
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back to comparison" }));
    await screen.findByText("Comparing 2 selected sacks");
  });
  it("opens supplier and bale-type groups, then exports only applied filters and every matching row", async () => {
    mount();
    await screen.findByRole("table", { name: "Profit by sack" });
    fireEvent.click(screen.getByRole("button", { name: "Suppliers" }));
    fireEvent.click(
      within(screen.getByRole("table", { name: "Profit by supplier" })).getByRole("button", { name: "Kabir Textiles" })
    );
    await screen.findByRole("table", { name: "Profit by sack" });
    fireEvent.click(screen.getByRole("button", { name: "Bale types" }));
    fireEvent.click(
      within(screen.getByRole("table", { name: "Profit by bale type" })).getByRole("button", { name: "Cream" })
    );
    await screen.findByRole("table", { name: "Profit by sack" });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "cardigan" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByRole("table", { name: "Profit by sack" });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "unapplied" },
    });
    const file = await new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 4, 33])).blob();
    mocks.fetch.mockResolvedValue({
      ok: true,
      blob: async () => file,
      headers: new Headers({
        "Content-Disposition": 'attachment; filename="full-report.xlsx"',
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Export Excel" }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalledWith(file, "full-report.xlsx"));
    const url = new URL(mocks.fetch.mock.calls[0][0], "https://erp.test");
    expect(url.pathname).toBe("/api/retail/sack-profitability/export");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      supplierId: "21",
      baleType: "Cream",
      search: "cardigan",
      companyId: "7",
    });
  });
  it("allows a read-only analyst, enforces assigned location and hides export without the Excel grant", async () => {
    mocks.company = {
      ...mocks.company,
      role: "View Only",
      assignedLocationId: 4,
    };
    mount({ excel: false, search: "&locationId=8" });
    await screen.findByRole("table", { name: "Profit by sack" });
    expect((screen.getByLabelText("Location") as HTMLSelectElement).disabled).toBe(true);
    expect(mocks.get.mock.calls.every(([url]) => String(url).includes("locationId=4"))).toBe(true);
    expect(screen.queryByRole("button", { name: "Export Excel" })).toBeNull();
  });
  it("keeps a missing bale type distinct from a literal tag and accepts group drill-through", async () => {
    mocks.get.mockImplementation(async (url: string) =>
      url === "/api/locations"
        ? []
        : {
            ...fixture(url),
            baleTypes: [
              { ...type, key: "", label: "Unspecified" },
              { ...type, key: "__unspecified__", label: "__unspecified__" },
            ],
          }
    );
    mount();
    await screen.findByRole("table", { name: "Profit by sack" });
    fireEvent.click(screen.getByRole("button", { name: "Bale types" }));
    fireEvent.click(
      within(screen.getByRole("table", { name: "Profit by bale type" })).getByRole("button", { name: "Unspecified" })
    );
    await screen.findByRole("table", { name: "Profit by sack" });
    const params = new URLSearchParams(window.location.search);
    expect(params.get("baleTypeMissing")).toBe("true");
    expect(params.has("baleType")).toBe(false);
    fireEvent.change(screen.getByLabelText("Bale type"), {
      target: { value: "name:__unspecified__" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByRole("table", { name: "Profit by sack" });
    const named = new URLSearchParams(window.location.search);
    expect(named.get("baleType")).toBe("__unspecified__");
    expect(named.has("baleTypeMissing")).toBe(false);
  });
  it("explains a historical reversed receipt and preserves the zero margin denominator", async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === "/api/locations") return [];
      const report = fixture(url);
      return {
        ...report,
        summary: {
          ...metrics,
          salesRevenue: "0.00",
          costOfGoodsSold: "0.00",
          grossProfit: "0.00",
          grossMarginPct: null,
          remainingCost: "0.00",
        },
        rows: [{ ...rows[0], status: "reversed" }],
        items: [],
        itemTotal: 0,
      };
    });
    mount({ search: "&sackId=31" });
    await screen.findByText(/This receipt was reversed/);
    expect(screen.getByText("Gross margin").nextElementSibling?.textContent).toBe("—");
    expect(screen.getByText("Original cost").nextElementSibling?.textContent).toBe("$23.50");
  });
  it.each(["analytics", "cost", "margin"] as const)(
    "denies rows and Excel before fetching when the %s grant is blocked",
    async (permission) => {
      mocks.company = { ...mocks.company, role: "View Only" };
      mount({ [permission]: false });
      await screen.findByText(/need Retail analytics, cost and profit permissions/);
      expect(mocks.get).not.toHaveBeenCalled();
      expect(mocks.fetch).not.toHaveBeenCalled();
    }
  );
  it.each(["cost", "import", "assigned location"] as const)(
    "withholds location inventory and queries when restricted by %s",
    (restriction) => {
      mocks.company = {
        ...mocks.company,
        role: "Owner",
        assignedLocationId: restriction === "assigned location" ? 4 : null,
      };
      mount({ inventory: true, cost: restriction !== "cost", import: restriction !== "import" });
      expect(screen.queryByRole("region", { name: "Exact sack location inventory" })).toBeNull();
      expect(mocks.get).not.toHaveBeenCalled();
    }
  );
  it("permits movement history without showing transfer controls or requesting a transfer preview", async () => {
    mocks.company.role = "Owner";
    mocks.get.mockImplementation(async (url: string) => {
      if (url === "/api/suppliers") return [];
      if (url.includes("/options?") || url.includes("/offloads?")) return { rows: [], nextOffset: null };
      return {
        rows: [
          {
            key: "r",
            sackId: 31,
            sackReference: "SACK-A",
            status: "receiving",
            originalLocationId: 4,
            locationId: 4,
            rowNumber: 1,
            variantId: 2,
            quantity: 2,
            remainingQuantity: 2,
            name: "Cardigan",
            supplierId: 21,
          },
        ],
        facets: { category: [], brand: [], size: [], color: [] },
        total: 1,
        nextOffset: null,
        summary: {
          receivingQuantity: 2,
          availableQuantity: 0,
          inTransitQuantity: 0,
          remainingQuantity: 2,
          remainingValue: "20",
          receivingValue: "20",
          availableValue: "0",
        },
      };
    });
    mount({ inventory: true, transfer: false });
    fireEvent.click(await screen.findByRole("button", { name: "Movement history" }));
    await screen.findByText("No offload movements recorded.");
    expect(screen.queryByRole("button", { name: /Offload .*pieces/ })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Select sack SACK-A" })).toBeNull();
    expect(mocks.get.mock.calls.some(([url]) => String(url).includes("/sack-offload/preview"))).toBe(false);
  });
  it("exports all location inventory pages for applied sacks independently of offload selection", async () => {
    const summary = {
      receivingQuantity: 2,
      availableQuantity: 0,
      inTransitQuantity: 0,
      soldQuantity: 0,
      discardedQuantity: 0,
      remainingQuantity: 2,
      remainingValue: "20",
      receivingValue: "20",
      availableValue: "0",
      soldValue: "0",
      discardedValue: "0",
      inTransitValue: "0",
    };
    const r = {
      key: "part",
      sackId: 31,
      sackReference: "SACK-A",
      sackCode: "RT-A",
      supplierId: 21,
      originalLocationId: 4,
      locationId: 4,
      receivedDate: "2026-11-05",
      rowNumber: 1,
      variantId: 2,
      barcode: "3390",
      status: "receiving",
      name: "Navy cardigan",
      originalQuantity: 2,
      quantity: 2,
      remainingQuantity: 2,
      averageCost: "10.00",
      remainingValue: "20.00",
    };
    mocks.get.mockImplementation(async (url: string) =>
      url.includes("/options?")
        ? {
            rows: rows.map((s) => ({
              id: s.sackId,
              reference: s.sackReference,
              code: s.sackCode,
            })),
            nextOffset: null,
          }
        : url === "/api/suppliers"
          ? []
          : {
              rows: [r],
              summary,
              total: 51,
              nextOffset: 50,
              facets: { category: [], brand: [], size: [], color: [] },
            }
    );
    mount({ inventory: true });
    await screen.findByRole("button", { name: "SACK-A" });
    const select = screen.getByLabelText("Add a sack to the filter");
    fireEvent.change(select, { target: { value: "31" } });
    fireEvent.change(select, { target: { value: "32" } });
    fireEvent.change(screen.getByLabelText("Current location"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByRole("button", { name: "SACK-A" });
    await waitFor(() =>
      expect(
        mocks.get.mock.calls.some(
          ([url]) => String(url).includes("sackIds=31%2C32") && String(url).includes("locationId=4")
        )
      ).toBe(true)
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Select sack SACK-A" }));
    expect(screen.getByRole("button", { name: "Offload 1 selected sacks" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove SACK-A from filter" }));
    const file = await new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04])).blob();
    mocks.fetch.mockResolvedValue({
      ok: true,
      blob: async () => file,
      headers: new Headers(),
    });
    fireEvent.click(screen.getByRole("button", { name: "Export Excel" }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalled());
    const url = new URL(mocks.fetch.mock.calls[0][0], "https://erp.test");
    expect(url.pathname).toBe("/api/retail/sack-location-inventory/export");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      companyId: "7",
      sackIds: "31,32",
      locationId: "4",
      status: "remaining",
    });
  });
  it("discards a completed download after the visible company changes", async () => {
    const ui = mount();
    await screen.findByRole("table", { name: "Profit by sack" });
    let finish!: (file: Blob) => void;
    mocks.fetch.mockResolvedValue({
      ok: true,
      headers: new Headers(),
      blob: () =>
        new Promise<Blob>((resolve) => {
          finish = resolve;
        }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Export Excel" }));
    await waitFor(() => expect(typeof finish).toBe("function"));
    beginCompanyCacheTransition();
    activateCompanyCacheScope(9);
    mocks.company = { ...mocks.company, id: 9 };
    ui.rerender(<RetailSackProfitability basePath="/retail/inventory" />);
    await screen.findByText("Open this report from its Retail company.");
    await act(async () => finish(await new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04])).blob()));
    expect(mocks.download).not.toHaveBeenCalled();
  });
});
