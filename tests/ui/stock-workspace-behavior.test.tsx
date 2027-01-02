/**
 * The ERP and Properties Stock workspaces, exercised:
 * - the Stock hub offers Stock Items, Stock Query, Offload Search and On The
 *   Way, and the OTW tab mounts the same On The Way screen the Inventory hub
 *   shows; the Inventory hub's Stock shortcut opens the first permitted tab;
 * - On The Way reads the live container OTW summary and the v2 OTW items;
 * - in a Properties company, Stock Query opens items under
 *   /properties/stock-query, the item detail returns to the Properties Stock
 *   Query tab and opens sale vouchers under /properties/vouchers, and the
 *   Excel import opens the Properties import page;
 * - Properties navigation registers Stock, item details and import for
 *   trading roles only, with correct parents, and the sidebar lists Stock only
 *   when the company can trade; the ERP route grants OTW through its own key.
 */
import React from "react";
import { cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";

const company = vi.hoisted(() => ({
  current: { id: 7, companyType: "erp", role: "Owner" } as Record<string, unknown>,
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: company.current }),
  useOptionalCompany: () => ({ selectedCompany: company.current }),
}));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDate: (value: string) => value, dateFormat: "YYYY-MM-DD" }),
}));
vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrencyContext: () => ({ formatAmount: (value: number) => String(value) }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/pages/stock-hub/StockItems", () => ({ default: () => <div>Stock items content</div> }));
vi.mock("@/pages/stock-hub/OffloadItemSearch", () => ({ default: () => <div>Offload content</div> }));
vi.mock("@/pages/LocationInventory", () => ({ default: () => <div>Location inventory content</div> }));
vi.mock("@/pages/containers-page/ContainersPage", () => ({ default: () => <div>Containers content</div> }));
vi.mock("@/pages/stockotw/StockOTWContent", () => ({ StockOTWContent: () => <div>On the way content</div> }));

import StockHub from "@/pages/StockHub";
import InventoryHub from "@/pages/InventoryHub";
import StockQuery from "@/pages/StockQuery";
import { useStockItemDetailState } from "@/pages/useStockItemDetailState";
import { useCombinedImportDialogState } from "@/components/useCombinedImportDialogState";
import { getPropertiesVisibleNavSections } from "@/components/PropertiesSidebar";
import {
  canNavigateProperties,
  findPropertiesNavigationEntry,
  getPropertiesParentRoute,
} from "@/properties/config/propertiesNavigation";
import { getErpRouteFeatureKeys } from "@shared/erpRouteAccess";

const properties = (role: string) => ({ companyType: "properties" as const, role });

function client(queryFn: (key: readonly unknown[]) => unknown = () => new Promise(() => undefined)) {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: ({ queryKey }) => queryFn(queryKey) as Promise<unknown> } },
  });
}

function mountAt(path: string, ui: React.ReactElement, queryClient = client()) {
  const memory = memoryLocation({ path, record: true });
  render(
    <QueryClientProvider client={queryClient}>
      <Router hook={memory.hook}>{ui}</Router>
    </QueryClientProvider>
  );
  return memory;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  company.current = { id: 7, companyType: "erp", role: "Owner" };
  window.history.replaceState({}, "", "/");
});

describe("Stock and Inventory hubs", () => {
  it("offers the four Stock tools and mounts the shared On The Way screen in both hubs", async () => {
    window.history.replaceState({}, "", "/stock?tab=otw");
    render(<StockHub />);
    expect(await screen.findByText("On the way content")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Stock Items",
      "Stock Query",
      "Offload Search",
      "On The Way",
    ]);
    cleanup();

    window.history.replaceState({}, "", "/inventory?tab=on-the-way");
    render(<InventoryHub />);
    expect(screen.getByText("On the way content")).toBeInTheDocument();
  });

  it("points the Inventory hub's Stock shortcut at the first permitted Stock tab", () => {
    const access = (keys: string[]) => ({ fullAccess: false, pageKeys: [...keys, "location_inventory"] });
    const hrefs: Array<string | null> = [];
    for (const keys of [["stock_items", "stock_otw"], ["stock_query"], ["stock_otw"]]) {
      render(<InventoryHub access={access(keys)} />);
      hrefs.push(screen.queryByRole("link")?.getAttribute("href") ?? null);
      cleanup();
    }
    expect(hrefs).toEqual(["/stock?tab=items", "/stock?tab=query", "/stock?tab=otw"]);
  });
});

describe("Properties Stock navigation", () => {
  it("opens a Properties stock item under /properties/stock-query", async () => {
    company.current = { id: 9, companyType: "properties", role: "Owner" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) =>
        String(url).includes("/details")
          ? Response.json({ inventoryLocations: [], purchases: [], sales: [] })
          : Response.json({ data: [{ id: 5, code: "SACK", name: "Sacks", active: true }], total: 1, totalPages: 1 })
      )
    );
    const user = userEvent.setup();
    const memory = mountAt("/properties/stock?tab=query", <StockQuery />);
    await user.click((await screen.findAllByText("Sacks"))[0]);
    await user.click(await screen.findByTestId("button-view-stock-item"));
    await waitFor(() => expect(memory.history.at(-1)).toBe("/properties/stock-query/5"));
  });

  it("returns from a Properties item to the Stock Query tab and opens its sales as Properties vouchers", () => {
    const hook = (path: string) => {
      const memory = memoryLocation({ path, record: true });
      const { result } = renderHook(() => useStockItemDetailState(), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client()}>
            <Router hook={memory.hook}>{children}</Router>
          </QueryClientProvider>
        ),
      });
      return { memory, result };
    };
    // The sale click reads only the voucher, station and date.
    const sale = { voucherId: 31, posStation: 2, saleDate: "2026-11-02 10:00:00" } as Parameters<
      ReturnType<typeof useStockItemDetailState>["handleSaleClick"]
    >[0];

    const props = hook("/properties/stock-query/5");
    props.result.current.handleBack();
    expect(props.memory.history.at(-1)).toBe("/properties/stock?tab=query");
    props.result.current.handleSaleClick(sale);
    expect(props.memory.history.at(-1)).toBe("/properties/voucher-detail/31");
    cleanup();

    const erp = hook("/stock-query/5");
    erp.result.current.handleSaleClick(sale);
    expect(erp.memory.history.at(-1)).toBe("/pos-daybook?date=2026-11-02&voucherId=31");
  });

  it("sends the Excel import to the import page of the selected company type", () => {
    const href = () =>
      renderHook(() => useCombinedImportDialogState({ onOpenChange: vi.fn() }), {
        wrapper: ({ children }) => <QueryClientProvider client={client()}>{children}</QueryClientProvider>,
      }).result.current.newItemsImportHref;
    expect(href()).toBe("/import-stock-items");
    company.current = { id: 9, companyType: "properties", role: "Owner" };
    expect(href()).toBe("/properties/import-stock-items");
  });

  it("registers Stock, item details and import for authorized inventory roles only, with correct parents", () => {
    for (const path of [
      "/properties/stock",
      "/properties/supplier-profit-check",
      "/properties/stock?tab=items",
      "/properties/stock?tab=query",
      "/properties/stock?tab=offload",
      "/properties/stock?tab=otw",
      "/properties/stock-query/123",
      "/properties/import-stock-items",
    ]) {
      expect(findPropertiesNavigationEntry(path), path).toBeDefined();
      expect(canNavigateProperties(path, { role: "User" }, properties("Developer"))).toBe(true);
      expect(canNavigateProperties(path, { role: "User" }, properties("Owner"))).toBe(true);
      expect(canNavigateProperties(path, { role: "User" }, properties("Admin"))).toBe(true);
      expect(canNavigateProperties(path, { role: "Developer" }, properties("User"))).toBe(false);
      expect(canNavigateProperties(path, { role: "Developer" }, { companyType: "erp", role: "Developer" })).toBe(false);
    }
    expect(getPropertiesParentRoute("/properties/supplier-profit-check")).toBe("/properties/suppliers");
    expect(getPropertiesParentRoute("/properties/stock?tab=otw")).toBeNull();
    expect(getPropertiesParentRoute("/properties/stock-query/123")).toBe("/properties/stock?tab=query");
    expect(getPropertiesParentRoute("/properties/import-stock-items")).toBe("/properties/stock?tab=items");

    const urls = (canTrade: boolean) =>
      getPropertiesVisibleNavSections(false, canTrade).flatMap((section) => section.items.map((item) => item.url));
    expect(urls(true)).toContain("/properties/stock");
    expect(urls(false)).not.toContain("/properties/stock");
    expect(urls(true)).toContain("/properties/supplier-profit-check");
    expect(urls(false)).not.toContain("/properties/supplier-profit-check");
    expect(getErpRouteFeatureKeys("/stock?tab=otw")).toEqual(["stock_items", "stock_query", "stock_otw"]);
  });
});

describe("On The Way data", () => {
  it("reads the live OTW container summary and the v2 OTW items", async () => {
    vi.doUnmock("@/pages/stockotw/StockOTWContent");
    vi.resetModules();
    const { default: StockOTW } = await import("@/pages/stockotw/StockOTW");
    const keys: string[] = [];
    mountAt(
      "/stock?tab=otw",
      <StockOTW />,
      client((key) => {
        keys.push(String(key[0]));
        return new Promise(() => undefined);
      })
    );
    await waitFor(() =>
      expect(keys).toEqual(
        expect.arrayContaining([
          "/api/containers?profile=otw-summary",
          "/api/containers/otw-items?profile=stock-otw-v2",
        ])
      )
    );
  });
});
