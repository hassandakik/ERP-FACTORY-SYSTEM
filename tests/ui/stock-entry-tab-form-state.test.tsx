/**
 * Factory Stock Entry form state: an entry keeps at most two product lines
 * with bales, the finishing-worker list follows the pressing category unless
 * the operator picks another, and each line's production position is kept
 * valid for the entry date: a single eligible position is chosen
 * automatically, an invalid choice is cleared, and lines that leave the cart
 * lose their choice.
 *
 * The hook runs inside the real app providers against the fake API.
 */
import { defined } from "@shared/defined";
import React from "react";
import { act, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  capCartToItemLimit,
  useStockEntryTabFormState,
  type CartItem,
} from "@/pages/factory/bale-stock-entry/useStockEntryTabFormState";
import { renderPage, respond, type RenderPageOptions } from "./pageHarness";

type FormState = ReturnType<typeof useStockEntryTabFormState>;

const PRODUCTS = [1, 2, 3].map((id) => ({
  id,
  name: `PRODUCT ${id}`,
  code: `P${id}`,
  articleCode: `ART${id}`,
  weightPerBaleKg: "25",
  active: true,
}));
const WORKERS = [
  { id: 4, fullName: "Ama Presser", active: true },
  { id: 5, fullName: "Kofi Presser", active: true },
  { id: 6, fullName: "Old Presser", active: false },
  { id: 7, fullName: "Esi Sorter", active: true },
];
const CATEGORIES = [
  { id: 20, name: "Sorting", workerIds: [7] },
  { id: 21, name: "Bale Pressing", workerIds: [4, 5, 6] },
];
const POSITIONS = [
  { id: 30, name: "Press 1", active: true, workerIds: [4] },
  { id: 31, name: "Press 2", active: true, workerIds: [5] },
  { id: 32, name: "Press 2 relief", active: false, workerIds: [5] },
];

function mount(api?: RenderPageOptions["api"]) {
  const current: { state: FormState | null } = { state: null };
  function Probe() {
    current.state = useStockEntryTabFormState();
    return null;
  }
  const page = renderPage(<Probe />, {
    appMode: "factory",
    company: { companyType: "factory" },
    api: (fake) => {
      fake.get("/api/factory/bale-products", PRODUCTS);
      fake.get("/api/factory/workers", WORKERS);
      fake.get("/api/factory/worker-categories", CATEGORIES);
      fake.get("/api/factory/production-positions", POSITIONS);
      fake.get("/api/factory/customers", []);
      api?.(fake);
    },
  });
  const state = () => defined(current.state, "form state");
  return { page, state };
}

async function cartOf(state: () => FormState, lines: Array<{ id: number; qty?: number; finalizedBy?: number | null }>) {
  await waitFor(() => expect(state().baleProducts).toHaveLength(3));
  const cart: CartItem[] = lines.map(({ id, qty = 1, finalizedBy = null }) => ({
    productId: id,
    product: defined(
      state().baleProducts?.find((product) => product.id === id),
      `product ${id}`
    ),
    qty,
    weightPerBaleKg: 25,
    finalizedBy,
    overrideLogoId: null,
  }));
  act(() => state().setCart(cart));
}

describe("the cart limit", () => {
  it("keeps the first two lines that have bales", () => {
    const line = (productId: number, qty: number) => ({ productId, qty }) as CartItem;
    expect(capCartToItemLimit([line(1, 0), line(2, 3), line(3, 1), line(4, 2)])).toEqual([line(2, 3), line(3, 1)]);
    expect(capCartToItemLimit([])).toEqual([]);
  });
});

describe("finishing workers", () => {
  it("offers the active workers of the pressing category until the operator chooses another", async () => {
    const { state } = mount();
    await cartOf(state, [{ id: 1 }]);
    await waitFor(() => expect(state().workerCategoryFilter).toBe("21"));
    expect(state().filteredWorkers.map((worker) => worker.id)).toEqual([4, 5]);

    act(() => {
      state().setWorkerCategoryFilterManual(true);
      state().setWorkerCategoryFilter("all");
    });
    expect(state().filteredWorkers.map((worker) => worker.id)).toEqual([4, 5, 7]);

    act(() => state().setWorkerCategoryFilter("20"));
    expect(state().filteredWorkers.map((worker) => worker.id)).toEqual([7]);

    // A category that no longer exists shows every active worker.
    act(() => state().setWorkerCategoryFilter("99"));
    expect(state().filteredWorkers.map((worker) => worker.id)).toEqual([4, 5, 7]);
  });

  it("does not load workers or positions while the cart is empty", async () => {
    const { page, state } = mount();
    await waitFor(() => expect(state().baleProducts).toHaveLength(3));
    expect(page.api.callsTo("GET", "/api/factory/workers")).toHaveLength(0);
    expect(page.api.callsTo("GET", "/api/factory/production-positions")).toHaveLength(0);
    expect(state().workerCategoryFilter).toBe("all");
  });
});

describe("production positions", () => {
  it("chooses the only eligible position and asks for the entry date", async () => {
    const { page, state } = mount();
    await cartOf(state, [{ id: 1, finalizedBy: 4 }]);
    await waitFor(() => expect(state().productionPositionByProduct).toEqual({ 1: 30 }));
    const asked = page.api.callsTo("GET", "/api/factory/production-positions").at(-1);
    expect(asked?.query.get("asOf")).toBe(state().entryDate);
  });

  it("leaves the choice open when the worker holds several positions, and keeps a valid choice", async () => {
    const { state } = mount();
    await cartOf(state, [{ id: 1, finalizedBy: 5 }]);
    await waitFor(() => expect(state().productionPositions).toHaveLength(3));
    // No choice is made for her: the operator picks one.
    expect(state().productionPositionByProduct).toEqual({});
    act(() => state().setProductionPositionByProduct({ 1: 32 }));
    await waitFor(() => expect(state().productionPositionByProduct).toEqual({ 1: 32 }));
  });

  it("clears an invalid choice, a line without a finishing worker and a line that left the cart", async () => {
    const { state } = mount();
    await cartOf(state, [
      { id: 1, finalizedBy: 4 },
      { id: 2, finalizedBy: null },
    ]);
    await waitFor(() => expect(state().productionPositionByProduct).toEqual({ 1: 30 }));
    // A stale choice (e.g. restored from a draft) is checked again when the cart changes:
    // Press 2 is not one of Ama's positions, and line 2 has no finishing worker.
    act(() => state().setProductionPositionByProduct({ 1: 31, 2: 31, 3: 30 }));
    await cartOf(state, [
      { id: 1, finalizedBy: 4, qty: 2 },
      { id: 2, finalizedBy: null },
    ]);
    await waitFor(() => expect(state().productionPositionByProduct).toEqual({ 1: 30, 2: null }));
    await cartOf(state, [{ id: 2, finalizedBy: 4 }]);
    await waitFor(() => expect(state().productionPositionByProduct).toEqual({ 2: 30 }));
  });

  it("chooses no position when the positions cannot be loaded", async () => {
    const { page, state } = mount((fake) =>
      fake.get("/api/factory/production-positions", respond(500, { message: "Positions offline" }))
    );
    await cartOf(state, [{ id: 1, finalizedBy: 4 }]);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/production-positions").length).toBeGreaterThan(0));
    await waitFor(() => expect(state().productionPositionsLoading).toBe(false), { timeout: 8000 });
    expect(state().productionPositions).toEqual([]);
    expect(state().productionPositionByProduct).toEqual({});
  });
});
