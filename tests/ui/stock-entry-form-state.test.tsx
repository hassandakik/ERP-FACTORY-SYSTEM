/**
 * The Stock Entry form-state hook, run under the real query client and a fixed
 * company: the worker picker defaults to the pressing group, falls back to all
 * active workers when a group is missing, and each cart line's production
 * position follows the worker who finalised it on the chosen entry date.
 */
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FactoryBaleProduct } from "@shared/schema";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import {
  MAX_ITEMS_PER_ENTRY,
  capCartToItemLimit,
  useStockEntryTabFormState,
  type CartItem,
} from "@/pages/factory/bale-stock-entry/useStockEntryTabFormState";
import { installFakeApi, respond } from "./fakeApi";
import { providersWrapper } from "./helpers";

const company: Company = { id: 4, name: "Factory", code: "F4", active: true, companyType: "factory" };

function product(id: number): FactoryBaleProduct {
  const row: Pick<FactoryBaleProduct, "id" | "name" | "articleCode"> = {
    id,
    name: `PRODUCT ${id}`,
    articleCode: `A${id}`,
  };
  return row as FactoryBaleProduct;
}

function line(id: number, finalizedBy: number | null, qty = 1): CartItem {
  return { productId: id, product: product(id), qty, weightPerBaleKg: 25, finalizedBy, overrideLogoId: null };
}

const workers = [
  { id: 1, fullName: "Ann", active: true },
  { id: 2, fullName: "Ben", active: true },
  { id: 3, fullName: "Cleo", active: false },
];

function mount() {
  const Providers = providersWrapper();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <Providers>
        <CompanyContext.Provider
          value={{
            selectedCompany: company,
            companies: [company],
            isLoading: false,
            isCheckingCompanySession: false,
            error: null,
            selectCompany: async () => true,
          }}
        >
          {children}
        </CompanyContext.Provider>
      </Providers>
    );
  }
  return renderHook(() => useStockEntryTabFormState(), { wrapper: Wrapper });
}

describe("capCartToItemLimit", () => {
  it("drops empty lines and keeps at most two product lines", () => {
    const capped = capCartToItemLimit([line(1, null, 0), line(2, null), line(3, null), line(4, null)]);
    expect(MAX_ITEMS_PER_ENTRY).toBe(2);
    expect(capped.map((item) => item.productId)).toEqual([2, 3]);
  });
});

describe("Stock Entry form state", () => {
  it("lists only active categories and defaults the worker filter to the pressing group", async () => {
    const api = installFakeApi();
    api.get("/api/factory/categories", [
      { id: 1, name: "Shirts", isActive: true },
      { id: 2, name: "Old", isActive: false },
    ]);
    api.get("/api/factory/workers", workers);
    api.get("/api/factory/worker-categories", [
      { id: 7, name: "Sorting", workerIds: [1] },
      { id: 8, name: "Bale PRESSING", workerIds: [2, 3] },
      { id: 9, name: "Loose" },
    ]);
    api.get("/api/factory/production-positions", []);
    const { result } = mount();

    await waitFor(() => expect(result.current.activeCategories.map((c) => c.id)).toEqual([1]));
    // Workers are only fetched once something is in the cart.
    expect(result.current.workers).toEqual([]);
    act(() => result.current.setCart([line(1, null)]));

    await waitFor(() => expect(result.current.workerCategoryFilter).toBe("8"));
    await waitFor(() => expect(result.current.filteredWorkers.map((w) => w.id)).toEqual([2]));

    act(() => {
      result.current.setWorkerCategoryFilterManual(true);
      result.current.setWorkerCategoryFilter("9");
    });
    expect(result.current.filteredWorkers).toEqual([]);

    act(() => result.current.setWorkerCategoryFilter("404"));
    expect(result.current.filteredWorkers.map((w) => w.id)).toEqual([1, 2]);

    act(() => result.current.setWorkerCategoryFilter("all"));
    expect(result.current.filteredWorkers.map((w) => w.id)).toEqual([1, 2]);
  });

  it("translates the item-limit message for the cashier", () => {
    installFakeApi();
    const { result } = mount();
    expect(result.current.tr("factory.stockEntry.baleLimitReached")).toBe("2-item limit reached");
  });

  it("keeps all active workers when no pressing group exists", async () => {
    const api = installFakeApi();
    api.get("/api/factory/workers", workers);
    api.get("/api/factory/worker-categories", [{ id: 7, name: "Sorting", workerIds: [1] }]);
    api.get("/api/factory/production-positions", []);
    const { result } = mount();
    act(() => result.current.setCart([line(1, null)]));

    await waitFor(() => expect(result.current.workerCategoryGroups).toHaveLength(1));
    expect(result.current.workerCategoryFilter).toBe("all");
    await waitFor(() => expect(result.current.filteredWorkers.map((w) => w.id)).toEqual([1, 2]));
  });

  it("assigns a worker's only production position and clears it when the worker or line changes", async () => {
    const api = installFakeApi();
    api.get("/api/factory/production-positions", ({ query }) =>
      query.get("asOf") === "2026-06-01"
        ? [{ id: 30, name: "Press B", active: true, workerIds: [5] }]
        : [
            { id: 10, name: "Press A", active: true, workerIds: [5, 6] },
            { id: 11, name: "Press A night", active: false, workerIds: [6] },
          ]
    );
    const { result } = mount();

    act(() => result.current.setCart([line(1, 5), line(2, 6), line(3, null)]));
    await waitFor(() => expect(result.current.productionPositionByProduct).toEqual({ 1: 10 }));

    // A valid manual choice for a worker with two positions is kept; a removed line's choice goes.
    act(() => result.current.setProductionPositionByProduct((current) => ({ ...current, 2: 11, 3: 99 })));
    act(() => result.current.setCart([line(1, 5), line(2, 6, 3)]));
    await waitFor(() => expect(result.current.productionPositionByProduct).toEqual({ 1: 10, 2: 11 }));

    // On another date worker 5 holds a different position and worker 6 none.
    act(() => result.current.setEntryDate("2026-06-01"));
    await waitFor(() => expect(result.current.productionPositionByProduct).toEqual({ 1: 30, 2: null }));
    expect(
      api.calls.some(
        (call) => call.path === "/api/factory/production-positions" && call.query.get("asOf") === "2026-06-01"
      )
    ).toBe(true);
  });

  it.each([
    ["with a server message", { message: "Positions offline" }],
    ["without a body", null],
  ])("leaves the line unassigned when production positions fail to load %s", async (_label, body) => {
    const api = installFakeApi();
    api.get("/api/factory/production-positions", respond(500, body));
    const { result } = mount();
    act(() => result.current.setCart([line(1, 5)]));

    await waitFor(() => expect(api.callsTo("GET", "/api/factory/production-positions").length).toBeGreaterThan(0));
    await waitFor(() => expect(result.current.productionPositionsLoading).toBe(false));
    expect(result.current.productionPositions).toEqual([]);
    expect(result.current.productionPositionByProduct).toEqual({});
  });

  it("leaves the line unassigned when the gateway answers an HTML error page", async () => {
    const api = installFakeApi();
    const fakeFetch = api.fetch;
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith("/api/factory/production-positions")
        ? new Response("<html>Bad gateway</html>", { status: 502 })
        : fakeFetch(input, init);
    const { result } = mount();
    act(() => result.current.setCart([line(1, 5)]));

    await waitFor(() => expect(result.current.productionPositionsLoading).toBe(false));
    expect(result.current.productionPositions).toEqual([]);
  });
});
