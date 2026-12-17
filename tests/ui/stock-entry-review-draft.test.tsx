/**
 * Factory Stock Entry review draft, with browser offline mode built in: the
 * operator can save the cart on this device and restore it later. A save keeps
 * each line's product name and production position with the entry details; a
 * restore brings them back only while every product still exists under the
 * same name and the saved location is still one of the company's.
 *
 * The hook runs inside the real app providers against the fake API. The
 * device-local encrypted store is spied on its real module namespace, and the
 * confirmation prompt is answered on its real module.
 */
import { defined } from "@shared/defined";
import React from "react";
import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1"));

import * as confirmHost from "@/components/ConfirmHost";
import * as reviewDrafts from "@/lib/offline/browserReviewDrafts";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import type { FactoryStockEntryReviewDraft } from "@/pages/factory/bale-stock-entry/factoryStockEntryReviewDraft";
import { useStockEntryTabFormState, type CartItem } from "@/pages/factory/bale-stock-entry/useStockEntryTabFormState";
import { renderPage } from "./pageHarness";

type FormState = ReturnType<typeof useStockEntryTabFormState>;

const PRODUCTS = [1, 2].map((id) => ({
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
];
const POSITIONS = [
  { id: 30, name: "Press 1", active: true, workerIds: [5] },
  { id: 31, name: "Press 2", active: true, workerIds: [5] },
];
const REF = { id: "draft-1", revision: "r1", updatedAt: 1 };

function mount() {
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
      fake.get("/api/locations", [{ id: 8, name: "Main yard" }]);
      fake.get("/api/factory/workers", WORKERS);
      fake.get("/api/factory/worker-categories", []);
      fake.get("/api/factory/production-positions", POSITIONS);
      fake.get("/api/factory/customers", []);
    },
  });
  const state = () => defined(current.state, "form state");
  vi.spyOn(confirmHost, "confirmAction").mockResolvedValue(true);
  return { page, state };
}

function saved(overrides: Partial<FactoryStockEntryReviewDraft> = {}): FactoryStockEntryReviewDraft {
  return {
    cart: [
      {
        productId: 2,
        productName: "PRODUCT 2",
        qty: 3,
        weightPerBaleKg: 25,
        finalizedBy: 5,
        overrideLogoId: null,
        productionPositionId: 31,
      },
    ],
    selectedLocationId: "8",
    entryDate: "2026-06-14",
    selectedCustomerId: "none",
    selectedLogoId: null,
    ...overrides,
  };
}

function stored(value: FactoryStockEntryReviewDraft) {
  return vi
    .spyOn(reviewDrafts, "openBrowserReviewDraft")
    .mockResolvedValue({ value, ref: REF, guard: () => undefined });
}

describe("Stock Entry review draft", () => {
  it("is offered in this build once a company is selected", async () => {
    const { state } = mount();
    expect(OFFLINE_MODE_ENABLED).toBe(true);
    await waitFor(() => expect(state().baleProducts).toHaveLength(2));
    expect(state().reviewDraft.available).toBe(true);
    expect(state().reviewDraft.canSave).toBe(false);
  });

  it("saves each line's product name and production position with the entry details", async () => {
    const { state } = mount();
    await waitFor(() => expect(state().baleProducts).toHaveLength(2));
    const save = vi.spyOn(reviewDrafts, "saveBrowserReviewDraft").mockResolvedValue(REF);
    const line: CartItem = {
      productId: 1,
      product: defined(state().baleProducts?.[0], "product 1"),
      qty: 2,
      weightPerBaleKg: 25,
      finalizedBy: 4,
      overrideLogoId: null,
    };
    act(() => {
      state().setCart([line]);
      state().setSelectedLocationId("8");
    });
    act(() => state().reviewDraft.save());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("factory-stock-entry", "cart", {
      cart: [
        {
          productId: 1,
          productName: "PRODUCT 1",
          qty: 2,
          weightPerBaleKg: 25,
          finalizedBy: 4,
          overrideLogoId: null,
          productionPositionId: null,
        },
      ],
      selectedLocationId: "8",
      entryDate: state().entryDate,
      selectedCustomerId: "none",
      selectedLogoId: null,
    });
    expect(await screen.findByText("Draft saved on device")).toBeInTheDocument();
  });

  it("restores the cart, its production positions and the entry details", async () => {
    const { state } = mount();
    await waitFor(() => expect(state().baleProducts).toHaveLength(2));
    await waitFor(() => expect(state().locations).toHaveLength(1));
    stored(saved());
    act(() => state().reviewDraft.restore());
    await waitFor(() => expect(state().cart).toHaveLength(1));
    expect(state().cart[0]).toMatchObject({ productId: 2, qty: 3, finalizedBy: 5, product: { name: "PRODUCT 2" } });
    expect(state().productionPositionByProduct).toEqual({ 2: 31 });
    expect(state().entryDate).toBe("2026-06-14");
    expect(state().selectedLocationId).toBe("8");
    expect(state().confirmDialogOpen).toBe(false);
    expect(await screen.findByText("Draft restored")).toBeInTheDocument();
  });

  it("refuses a draft whose product was renamed", async () => {
    const { state } = mount();
    await waitFor(() => expect(state().baleProducts).toHaveLength(2));
    const draft = saved();
    stored({ ...draft, cart: [{ ...draft.cart[0], productName: "OLD NAME" }] });
    act(() => state().reviewDraft.restore());
    expect(
      await screen.findByText("A saved product is unavailable or renamed. Review the catalogue before restoring.")
    ).toBeInTheDocument();
    expect(state().cart).toEqual([]);
  });

  it("refuses a draft whose location is no longer the company's", async () => {
    const { state } = mount();
    await waitFor(() => expect(state().baleProducts).toHaveLength(2));
    await waitFor(() => expect(state().locations).toHaveLength(1));
    stored(saved({ selectedLocationId: "9" }));
    act(() => state().reviewDraft.restore());
    expect(
      await screen.findByText("The saved location is unavailable. Load the company locations before restoring.")
    ).toBeInTheDocument();
    expect(state().cart).toEqual([]);
    expect(state().selectedLocationId).toBe("");
  });
});
