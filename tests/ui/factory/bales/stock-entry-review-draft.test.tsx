import { act, screen, waitFor } from "@testing-library/react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { useLayoutEffect } from "react";
import {
  capCartToItemLimit,
  useStockEntryTabFormState,
} from "@/pages/factory/bale-stock-entry/useStockEntryTabFormState";
import * as drafts from "@/lib/offline/browserReviewDrafts";
import * as confirmation from "@/components/ConfirmHost";
import { renderPage } from "../../pageHarness";
const products = [
  { id: 1, name: "LADY DRESS", weightPerBaleKg: "45", active: true },
  { id: 2, name: "MEN SHIRT", active: true },
  { id: 3, name: "KIDS MIX", active: true },
  { id: 4, name: "OLD STOCK", active: false },
];
const workers = [
  { id: 21, fullName: "Ali Presser", active: true },
  { id: 22, name: "Bea Baler", active: true },
  { id: 23, fullName: "Gone Worker", active: false },
];
const positions = [
  { id: 31, name: "Press Line A", active: true, workerIds: [21, 22] },
  { id: 32, name: "Press Line B", active: true, workerIds: [22] },
];

vi.hoisted(() => {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
});
afterAll(() => vi.unstubAllEnvs());

function openForm() {
  let current: ReturnType<typeof useStockEntryTabFormState> | undefined;
  function Harness() {
    const form = useStockEntryTabFormState();
    useLayoutEffect(() => {
      current = form;
    });
    return null;
  }
  const page = renderPage(<Harness />, {
    appMode: "factory",
    company: { companyType: "factory" },
    api: (api) => {
      api.get("/api/factory/bale-products", products);
      api.get("/api/locations", [{ id: 9, name: "Main Store", active: true }]);
      api.get("/api/factory/categories", [{ id: 5, name: "Dresses", isActive: true }]);
      api.get("/api/factory/workers", workers);
      api.get("/api/factory/worker-categories", [
        { id: 41, name: "Pressing Team", workerIds: [21, 23] },
        { id: 42, name: "Sorting", workerIds: [22] },
        { id: 43, name: "Unassigned" },
      ]);
      api.get("/api/factory/production-positions", positions);
      api.get("/api/factory/customers", []);
      api.get("/api/factory/label-design-colors", []);
    },
  });
  const form = () => {
    if (!current) throw new Error("Form was not mounted");
    return current;
  };
  return { form, page };
}

describe("Stock entry form review drafts", () => {
  it("saves and deliberately restores a draft without posting stock, rejecting stale catalogue and location data", async () => {
    const { form, page } = openForm();
    const ref = { id: "review-cart", revision: "revision-1", updatedAt: 1 };
    const save = vi.spyOn(drafts, "saveBrowserReviewDraft").mockResolvedValue(ref);
    const open = vi.spyOn(drafts, "openBrowserReviewDraft");
    vi.spyOn(confirmation, "confirmAction").mockResolvedValue(true);
    await waitFor(() => expect(form().baleProducts).toHaveLength(4));
    const product = form().baleProducts?.[0];
    if (!product) throw new Error("Missing test product");
    const item = { productId: product.id, product, qty: 2, weightPerBaleKg: 45, finalizedBy: 21, overrideLogoId: null };
    expect(form().reviewDraft.available).toBe(true);
    expect(capCartToItemLimit([{ ...item, qty: 0 }, item, item, item])).toEqual([item, item]);
    act(() => {
      form().setCart([item]);
      form().setSelectedLocationId("9");
      form().setSelectedCustomerId("51");
      form().setSelectedLogoId(12);
      form().setEntryDate("2026-12-18");
    });
    await waitFor(() => expect(form().productionPositionByProduct[1]).toBe(31));
    const value = {
      cart: [
        {
          productId: 1,
          productName: "LADY DRESS",
          qty: 2,
          weightPerBaleKg: 45,
          finalizedBy: 21,
          overrideLogoId: null,
          productionPositionId: 31,
        },
      ],
      selectedLocationId: "9",
      selectedCustomerId: "51",
      selectedLogoId: 12,
      entryDate: "2026-12-18",
    };
    act(() => form().reviewDraft.save());
    await waitFor(() => expect(form().reviewDraft.currentDraft()).toEqual(ref));
    await waitFor(() => expect(form().reviewDraft.busy).toBe(false));
    expect(save).toHaveBeenCalledWith("factory-stock-entry", "cart", value);
    act(() => {
      form().setCart([]);
      form().setSelectedCustomerId("none");
      form().setSelectedLocationId("");
      form().setConfirmDialogOpen(true);
    });
    const guard = vi.fn();
    open.mockResolvedValue({ value, ref, guard });
    act(() => form().reviewDraft.restore());
    await waitFor(() => expect(form().cart).toEqual([item]));
    await waitFor(() => expect(form().reviewDraft.busy).toBe(false));
    expect(form().selectedCustomerId).toBe("51");
    expect(form().selectedLocationId).toBe("9");
    expect(form().selectedLogoId).toBe(12);
    expect(form().productionPositionByProduct[1]).toBe(31);
    expect(form().confirmDialogOpen).toBe(false);
    expect(guard).toHaveBeenCalled();

    open.mockResolvedValue({ value: { ...value, cart: [{ ...value.cart[0], productName: "Renamed" }] }, ref, guard });
    act(() => form().reviewDraft.restore());
    expect(await screen.findByText(/A saved product is unavailable or renamed/)).toBeInTheDocument();
    await waitFor(() => expect(form().reviewDraft.busy).toBe(false));
    open.mockResolvedValue({ value: { ...value, selectedLocationId: "99" }, ref, guard });
    act(() => form().reviewDraft.restore());
    expect(await screen.findByText(/The saved location is unavailable/)).toBeInTheDocument();
    expect(form().cart).toEqual([item]);
    expect(form().selectedLocationId).toBe("9");
    expect(page.writes()).toEqual([]);
  });

  it("filters active workers and reconciles a manually selected production position", async () => {
    const { form } = openForm();
    await waitFor(() => expect(form().baleProducts).toHaveLength(4));
    const product = form().baleProducts?.[0];
    if (!product) throw new Error("Missing test product");
    const item = { productId: product.id, product, qty: 2, weightPerBaleKg: 45, finalizedBy: 21, overrideLogoId: null };
    act(() => form().setCart([item]));
    await waitFor(() => expect(form().workerCategoryFilter).toBe("41"));
    expect(form().filteredWorkers.map((w) => w.id)).toEqual([21]);
    expect(form().tr("factory.permissions.productionTargets")).toBe("Production Targets");
    act(() => {
      form().setWorkerCategoryFilterManual(true);
      form().setWorkerCategoryFilter("42");
      form().setCart([{ ...item, finalizedBy: 22 }]);
      form().setProductionPositionByProduct({ [product.id]: 32 });
    });
    await waitFor(() => expect(form().filteredWorkers.map((w) => w.id)).toEqual([22]));
    expect(form().productionPositionByProduct[1]).toBe(32);
    act(() => form().setWorkerCategoryFilter("missing"));
    expect(form().filteredWorkers.map((w) => w.id)).toEqual([21, 22]);
    act(() => form().setWorkerCategoryFilter("43"));
    expect(form().filteredWorkers).toEqual([]);
    act(() => form().setCart([{ ...item, finalizedBy: null }]));
    await waitFor(() => expect(form().productionPositionByProduct[1]).toBeNull());
    act(() => form().setCart([]));
    await waitFor(() => expect(form().productionPositionByProduct).toEqual({}));
  });
});
