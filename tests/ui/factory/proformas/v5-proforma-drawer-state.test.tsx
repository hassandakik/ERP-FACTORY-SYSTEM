/**
 * V5 proforma drawer state, driven directly: the create drawer keeps one row
 * per article with a real physical count, prices lines at the catalogue
 * production price, refuses quantities that are not whole positive numbers
 * and needs a container when it sends to loading; the edit drawer resets
 * everything when it closes and refuses to save before the proforma loads.
 *
 * Each hook runs inside the real app providers against the fake API.
 */
import { defined } from "@shared/defined";
import React, { useState } from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ArticleRow } from "@/pages/factory/createproformav5drawer/types";
import { CreateProformaV5DrawerSectionContent } from "@/pages/factory/stock-allocation-v5-proforma/CreateProformaV5DrawerSectionContent";
import { useCreateProformaV5DrawerState } from "@/pages/factory/stock-allocation-v5-proforma/useCreateProformaV5DrawerState";
import { useEditProformaV5DrawerState } from "@/pages/factory/stock-allocation-v5-proforma/useEditProformaV5DrawerState";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { CUSTOMERS, PRODUCTS } from "./v5ProformaPage";

type CreateState = ReturnType<typeof useCreateProformaV5DrawerState>;
type EditState = ReturnType<typeof useEditProformaV5DrawerState>;

const CREATE_URL = "/api/factory/v5/proforma-with-loading";

function article(code: string, currentStock: number | undefined, freeToPromise = 5): ArticleRow {
  return {
    articleCode: code,
    productName: `${code} Bales`,
    stockAvailable: currentStock ?? 0,
    currentStock,
    totalLoaded: 0,
    expectedToLoad: 0,
    freeToPromise,
  };
}

const CREATE_ROWS: ArticleRow[] = [
  article("A1", 20, 15),
  article("B2", 3, 3),
  article("W3", 10, 10),
  article(" a1 ", 7),
  article("N5", Number.NaN),
  article("M6", -1),
  article("U7", undefined),
];

function withCatalogue(extra?: RenderPageOptions["api"]): RenderPageOptions["api"] {
  return (fake) => {
    fake.get("/api/factory/customers", CUSTOMERS);
    fake.get("/api/factory/bale-products", PRODUCTS);
    fake.get("/api/factory/customer-price-lists/:id", []);
    extra?.(fake);
  };
}

function mountCreate(api?: RenderPageOptions["api"]) {
  window.localStorage.clear();
  const current: { state: CreateState | null } = { state: null };
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  function Probe() {
    const state = useCreateProformaV5DrawerState({ open: true, onClose, articleRows: CREATE_ROWS, onSuccess });
    current.state = state;
    // The drawer's own quantity table, fed by the same state.
    return (
      <table>
        <CreateProformaV5DrawerSectionContent {...state} />
      </table>
    );
  }
  const page = renderPage(<Probe />, {
    appMode: "factory",
    company: { companyType: "factory" },
    api: withCatalogue(api),
  });
  const state = () => defined(current.state, "create drawer state");
  return { page, state, onClose, onSuccess };
}

describe("V5 create proforma drawer state", () => {
  it("keeps one row per article, and only rows with a real physical count", () => {
    const { state } = mountCreate();
    expect(state().articleRows.map((row) => row.articleCode)).toEqual(["A1", "B2", "W3"]);
  });

  it("prices every line it can at the catalogue production price", async () => {
    const { state } = mountCreate();
    await waitFor(() => expect(state().productsQuery.data).toHaveLength(3));
    act(() => state().applyCatalogProductionPrice());
    expect(state().sellingPrices).toMatchObject({ A1: "30", B2: "45" });
    // W3 has no production price in the catalogue, so it is left alone.
    expect(state().sellingPrices.W3).toBeUndefined();
  });

  it("refuses quantities that are not whole positive numbers and leaves them out of the totals", () => {
    const { page, state } = mountCreate();
    act(() => {
      state().handleQtyChange("A1", "abc");
      state().handleQtyChange("B2", "-3");
    });
    expect(state().totalQty).toBe(0);
    expect(state().totalKg).toBe(0);
    expect(state().totalValue).toBe(0);
    expect(state().warningCount).toBe(0);

    // ⌘+S submits the same way Ctrl+S does.
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", metaKey: true }));
    });
    expect(state().errors).toMatchObject({
      qty_A1: "Must be a number",
      qty_B2: "Cannot be negative",
      lines: "Enter at least one quantity",
    });
    expect(page.writes()).toEqual([]);
    expect(within(screen.getByTestId("row-v5-create-A1")).getByText("Must be a number")).toBeInTheDocument();
    expect(screen.getByTestId("input-v5-qty-B2")).toHaveClass("border-destructive");

    act(() => state().handleQtyChange("A1", "2"));
    expect(state().errors.qty_A1).toBeUndefined();
    expect(state().errors.qty_B2).toBe("Cannot be negative");
  });

  it("needs a container to send to loading, and counts containers from one when the count is blank", () => {
    const { page, state } = mountCreate();
    act(() => {
      state().setCustomerId("5");
      state().setProformaName("PF");
      state().setDestination("MALI");
      state().handleQtyChange("A1", "1");
      state().setSendToLoading(true);
    });
    act(() => state().removeContainer(0));
    expect(state().containerNames).toEqual([]);
    expect(state().containerCount).toBe("1");
    act(() => state().handleSubmit());
    expect(state().errors.containers).toBe("Add at least one container");
    expect(page.writes()).toEqual([]);

    act(() => state().setContainerCount(""));
    act(() => state().addContainer());
    expect(state().containerCount).toBe("2");
    act(() => state().setContainerCount(""));
    act(() => state().removeContainer(0));
    expect(state().containerCount).toBe("1");
  });

  it("sends a blank per-kg rate and a blank bale price as zero", async () => {
    const { page, state, onClose, onSuccess } = mountCreate((fake) => fake.post(CREATE_URL, { id: 80 }));
    act(() => {
      state().setCustomerId("5");
      state().setProformaName("PF");
      state().setDestination("MALI");
      state().handleQtyChange("A1", "2");
      state().handleQtyChange("W3", "1");
      state().setPricingModes({ A1: "per_kg" });
    });
    act(() => state().handleSubmit());
    await waitFor(() => expect(page.sent("POST", CREATE_URL)).toHaveLength(1));
    expect(page.sent("POST", CREATE_URL)[0]).toMatchObject({
      lines: [
        { articleCode: "A1", quantity: 2, pricePerBale: "0", pricingMode: "per_kg", pricePerKg: "0" },
        { articleCode: "W3", quantity: 1, pricePerBale: "0", pricingMode: "per_bale" },
      ],
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

const PROFORMA = {
  id: 40,
  customerId: 5,
  companyId: 1,
  name: "PF Edit",
  destination: "MALI",
  isActive: false,
  lines: [
    {
      id: 401,
      articleCode: "A1",
      productName: "A1 Bales",
      quantity: 4,
      pricePerBale: "40",
      weightPerBaleKg: "50",
      pricingMode: "per_bale",
      pricePerKg: null,
    },
  ],
};

const EDIT_ROWS: ArticleRow[] = [article("A1", 20, 15), article("ART-9", 4, 4)];

const EDIT_PRODUCTS = [
  ...PRODUCTS,
  { id: 9, code: "P9", articleCode: "ART-9", weightPerBaleKg: "40", sellingPrice: "20", productionPrice: "18" },
];

function mountEdit(api?: RenderPageOptions["api"]) {
  const current: { state: EditState | null; setOpen: ((open: boolean) => void) | null } = {
    state: null,
    setOpen: null,
  };
  function Probe() {
    const [open, setOpen] = useState(true);
    current.setOpen = setOpen;
    current.state = useEditProformaV5DrawerState({
      open,
      onClose: () => undefined,
      proformaId: 40,
      articleRows: EDIT_ROWS,
      onSuccess: () => undefined,
    });
    return null;
  }
  const page = renderPage(<Probe />, {
    appMode: "factory",
    company: { companyType: "factory" },
    api: (fake) => {
      fake.get("/api/factory/customer-proformas/40", PROFORMA);
      fake.get("/api/factory/bale-products", EDIT_PRODUCTS);
      fake.get("/api/factory/customer-price-lists/:id", []);
      api?.(fake);
    },
  });
  const state = () => defined(current.state, "edit drawer state");
  const setOpen = (open: boolean) => act(() => defined(current.setOpen, "open setter")(open));
  return { page, state, setOpen };
}

describe("V5 edit proforma drawer state", () => {
  it("prices added articles at the catalogue production price, matching products by article code", async () => {
    const { state } = mountEdit();
    await waitFor(() => expect(state().initialized).toBe(true));
    await waitFor(() => expect(state().productsQuery.data).toHaveLength(4));
    expect(state().productMap().get("ART-9")?.id).toBe(9);
    act(() => state().applyCatalogProductionPrice());
    expect(state().appliedPrice).toBe("prod");
    expect(state().prices).toMatchObject({ A1: "30", "ART-9": "18" });
  });

  it("clears the chosen prices and every filter when it closes, and fills the form again when it reopens", async () => {
    const { state, setOpen } = mountEdit();
    await waitFor(() => expect(state().proformaName).toBe("PF Edit"));
    expect(state().destination).toBe("MALI");
    expect(state().isActive).toBe(false);
    act(() => {
      state().setShowZeroItems(false);
      state().setHideNonPositive(true);
      state().setShowGarbageWipers(true);
      state().setCatalogFilter("Cotton");
      state().applyCatalogSellingPrice();
    });

    expect(state().appliedPrice).toBe("sell");

    setOpen(false);
    expect(state()).toMatchObject({
      appliedPrice: null,
      showZeroItems: true,
      hideNonPositive: false,
      showGarbageWipers: false,
      catalogFilter: "__all__",
    });

    setOpen(true);
    await waitFor(() => expect(state().proformaName).toBe("PF Edit"));
    expect(state().quantities).toEqual({ A1: "4" });
  });

  it("refuses to save before the proforma has loaded", async () => {
    const { page, state } = mountEdit((fake) =>
      fake.get("/api/factory/customer-proformas/40", respond(500, { message: "down" }))
    );
    act(() => state().saveMutation.mutate());
    await waitFor(() => expect(state().saveMutation.isError).toBe(true));
    expect(state().saveMutation.error?.message).toBe("The proforma is still loading. Try again in a moment.");
    expect(page.writes()).toEqual([]);
  });

  it("reports a catalogue that failed to load", async () => {
    const { state } = mountEdit((fake) => fake.get("/api/factory/bale-products", respond(500, { message: "down" })));
    await waitFor(() => expect(state().productsQuery.error?.message).toBe("Failed to load products"), {
      timeout: 6000,
    });
  });
});
