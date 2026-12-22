/**
 * The V5 Edit Proforma state behind the drawer and full page
 * (client/src/pages/factory/stock-allocation-v5-proforma/useEditProformaV5DrawerState.ts):
 * catalogue production prices, closing the editor, saving too early or without
 * a destination, and a catalogue that fails to load.
 */
import React from "react";
import { act, screen, waitFor } from "@testing-library/react";
import { defined } from "@shared/defined";
import {
  useEditProformaV5DrawerState,
  type ArticleRow,
  type Props,
} from "@/pages/factory/stock-allocation-v5-proforma/useEditProformaV5DrawerState";
import { renderPage, respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";

type State = ReturnType<typeof useEditProformaV5DrawerState>;

const ROWS: ArticleRow[] = [
  {
    articleCode: "A1",
    productName: "Alpha Bales",
    stockAvailable: 20,
    totalLoaded: 0,
    expectedToLoad: 0,
    freeToPromise: 15,
  },
  {
    articleCode: "B2",
    productName: "Beta Bales",
    stockAvailable: 3,
    totalLoaded: 0,
    expectedToLoad: 0,
    freeToPromise: 3,
  },
  {
    articleCode: "W3",
    productName: "Wiper Rags",
    stockAvailable: 10,
    totalLoaded: 0,
    expectedToLoad: 0,
    freeToPromise: 10,
  },
];

// B2 is catalogued under its own product code with the allocation's article code beside it.
const PRODUCTS = [
  { id: 1, code: "A1", articleCode: null, weightPerBaleKg: "50", sellingPrice: "40", productionPrice: "30" },
  { id: 2, code: "BB-2", articleCode: "B2", weightPerBaleKg: "60", sellingPrice: "55", productionPrice: "45" },
  { id: 3, code: "W3", articleCode: null, weightPerBaleKg: null, sellingPrice: null, productionPrice: null },
];

const PROFORMA = {
  id: 40,
  customerId: 5,
  companyId: 1,
  name: "PF Edit",
  destination: null,
  isActive: false,
  lines: [
    {
      id: 401,
      articleCode: "A1",
      productName: "Alpha Bales",
      quantity: 4,
      pricePerBale: "41",
      weightPerBaleKg: "50",
      pricingMode: "per_bale",
      pricePerKg: null,
    },
  ],
};

function Probe({ onState, ...props }: Props & { onState: (state: State) => void }) {
  onState(useEditProformaV5DrawerState(props));
  return null;
}

function openState(api?: (api: FakeApi) => void) {
  let latest: State | undefined;
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  const probe = (open: boolean) => (
    <Probe
      open={open}
      onClose={onClose}
      onSuccess={onSuccess}
      proformaId={40}
      articleRows={ROWS}
      onState={(state) => (latest = state)}
    />
  );
  const page = renderPage(probe(true), {
    appMode: "factory",
    company: { companyType: "factory" },
    api: (fake) => {
      fake.get("/api/factory/customer-proformas/40", PROFORMA);
      fake.get("/api/factory/bale-products", PRODUCTS);
      fake.get("/api/factory/customer-price-lists/:id", []);
      fake.put("/api/factory/customer-proformas/40", { id: 40 });
      api?.(fake);
    },
  });
  const state = () => defined(latest, "the edit proforma state");
  const setOpen = (open: boolean) => page.rerender(probe(open));
  return { page, state, setOpen, onSuccess };
}

describe("V5 Edit Proforma state", () => {
  it("fills catalogue production prices, matching products by their article code too", async () => {
    const { state } = openState();
    await waitFor(() => expect(state().initialized).toBe(true));
    await waitFor(() => expect(state().productsQuery.data).toHaveLength(PRODUCTS.length));
    act(() => state().applyCatalogProductionPrice());

    expect(state().prices).toMatchObject({ A1: "30", B2: "45" });
    expect(state().prices.W3).toBeUndefined();
    expect(state().appliedPrice).toBe("prod");
  });

  it("discards unsaved edits and resets every filter when the editor closes", async () => {
    const { state, setOpen } = openState();
    await waitFor(() => expect(state().proformaName).toBe("PF Edit"));
    act(() => {
      state().setProformaName("Renamed");
      state().setDestination("MALI");
      state().setQuantities({ A1: "9" });
      state().setShowZeroItems(false);
      state().setHideNonPositive(true);
      state().setShowGarbageWipers(true);
      state().setCatalogFilter("Cotton");
      state().setAppliedPrice("sell");
    });

    setOpen(false);
    // The still-loaded proforma is laid out again from what was saved.
    await waitFor(() => expect(state().proformaName).toBe("PF Edit"));
    expect(state().destination).toBe("");
    expect(state().quantities).toEqual({ A1: "4" });
    expect(state().appliedPrice).toBeNull();
    expect(state().showZeroItems).toBe(true);
    expect(state().hideNonPositive).toBe(false);
    expect(state().showGarbageWipers).toBe(false);
    expect(state().catalogFilter).toBe("__all__");
  });

  it("will not save before the proforma has loaded", async () => {
    let release: (value: object) => void = () => undefined;
    const loading = new Promise<object>((resolve) => (release = resolve));
    const { page, state } = openState((api) => api.get("/api/factory/customer-proformas/40", () => loading));
    act(() => state().saveMutation.mutate());

    expect(await screen.findByText("The proforma is still loading. Try again in a moment.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    release(PROFORMA);
    await waitFor(() => expect(state().initialized).toBe(true));
  });

  it("asks for a destination before saving a proforma that has none", async () => {
    const { page, state, onSuccess } = openState();
    await waitFor(() => expect(state().initialized).toBe(true));
    expect(state().destination).toBe("");
    act(() => state().saveMutation.mutate());

    expect(await screen.findByText("Select a destination before saving this proforma")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("reports a catalogue that fails to load", async () => {
    const { state } = openState((api) =>
      api.get("/api/factory/bale-products", respond(500, { message: "Catalogue offline" }))
    );
    await waitFor(() => expect(state().productsQuery.isError).toBe(true), { timeout: 8000 });
    expect(state().productsQuery.error?.message).toBe("Failed to load products");
  });
});
