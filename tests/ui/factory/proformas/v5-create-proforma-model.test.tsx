/**
 * The V5 Create Proforma model behind the drawer and full page
 * (client/src/pages/factory/createproformav5drawer/useCreateProformaV5Model.ts and
 * useCreateProformaV5Handlers.ts): which allocation rows it offers, how it
 * validates and totals typed values, the catalogue production-price action,
 * container bookkeeping and the exact proforma it posts.
 */
import React from "react";
import { act, waitFor } from "@testing-library/react";
import { defined } from "@shared/defined";
import { useCreateProformaV5Model } from "@/pages/factory/createproformav5drawer/useCreateProformaV5Model";
import type { ArticleRow, Props } from "@/pages/factory/createproformav5drawer/types";
import { renderPage } from "../../pageHarness";
import { CUSTOMERS, PRODUCTS } from "./v5ProformaPage";

type Model = ReturnType<typeof useCreateProformaV5Model>;

const CREATE_URL = "/api/factory/v5/proforma-with-loading";

function article(overrides: Partial<ArticleRow> & Pick<ArticleRow, "articleCode" | "productName">): ArticleRow {
  return {
    stockAvailable: 10,
    currentStock: 10,
    totalLoaded: 0,
    expectedToLoad: 0,
    freeToPromise: 10,
    ...overrides,
  };
}

const ROWS: ArticleRow[] = [
  article({ articleCode: "A1", productName: "Alpha Bales", categoryName: "Cotton" }),
  article({ articleCode: "W3", productName: "Wiper Rags", currentStock: 4, freeToPromise: 4 }),
  article({ articleCode: "X9", productName: "Loose Item", categoryName: "Cotton", currentStock: 2 }),
];

function Probe({ onModel, ...props }: Props & { onModel: (model: Model) => void }) {
  onModel(useCreateProformaV5Model(props));
  return null;
}

function openModel(options: { open?: boolean; rows?: ArticleRow[] } = {}) {
  window.localStorage.clear();
  let latest: Model | undefined;
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  const page = renderPage(
    <Probe
      open={options.open ?? true}
      onClose={onClose}
      onSuccess={onSuccess}
      articleRows={options.rows ?? ROWS}
      onModel={(model) => (latest = model)}
    />,
    {
      appMode: "factory",
      company: { companyType: "factory" },
      api: (api) => {
        api.get("/api/factory/customers", CUSTOMERS);
        api.get("/api/factory/bale-products", PRODUCTS);
        api.get("/api/factory/customer-price-lists/:id", []);
        api.post(CREATE_URL, { id: 80 });
      },
    }
  );
  const model = () => defined(latest, "the create proforma model");
  return { page, model, onClose, onSuccess };
}

async function productsLoaded(model: () => Model) {
  await waitFor(() => expect(model().productsQuery.data).toHaveLength(PRODUCTS.length));
}

async function fillHeader(model: () => Model) {
  act(() => {
    model().setCustomerId("5");
    model().setProformaName("  PF Lusaka ");
    model().setDestination(" LUSAKA ");
  });
}

describe("V5 Create Proforma model", () => {
  it("offers each article once and only rows with a real physical count", () => {
    const { model } = openModel({
      rows: [
        ...ROWS,
        article({ articleCode: "a1 ", productName: "Alpha duplicate" }),
        article({ articleCode: "N5", productName: "Negative count", currentStock: -1 }),
        article({ articleCode: "U6", productName: "Unknown count", currentStock: undefined }),
      ],
    });
    expect(model().articleRows.map((row) => row.articleCode)).toEqual(["A1", "W3", "X9"]);
  });

  it("names every invalid quantity and a missing container, and sends nothing", async () => {
    const { page, model } = openModel();
    await fillHeader(model);
    act(() => {
      model().handleQtyChange("A1", "abc");
      model().handleQtyChange("W3", "-3");
      model().setSendToLoading(true);
      model().removeContainer(0);
    });
    // Unreadable or negative quantities never count towards the totals.
    expect(model().totalQty).toBe(0);
    expect(model().containerNames).toEqual([]);
    act(() => model().handleSubmit());

    expect(model().errors).toEqual({
      lines: "Enter at least one quantity",
      qty_A1: "Must be a number",
      qty_W3: "Cannot be negative",
      containers: "Add at least one container",
    });
    expect(page.writes()).toEqual([]);

    // Typing a new quantity clears that row's error.
    act(() => model().handleQtyChange("A1", "2"));
    expect(model().errors.qty_A1).toBeUndefined();
  });

  it("posts zero prices for lines that have no selling or per-kg price", async () => {
    const { page, model, onClose, onSuccess } = openModel();
    await productsLoaded(model);
    await fillHeader(model);
    act(() => {
      model().handleQtyChange("W3", "2");
      model().handleQtyChange("X9", "1");
      model().setPricingModes({ W3: "per_kg" });
    });
    // A per-kg line without a bale weight adds nothing to the value.
    expect(model().totalValue).toBe(0);
    act(() => model().handleSubmit());

    await waitFor(() => expect(page.sent("POST", CREATE_URL)).toHaveLength(1));
    expect(page.sent("POST", CREATE_URL)[0]).toEqual({
      customerId: 5,
      name: "PF Lusaka",
      destination: "LUSAKA",
      isActive: true,
      lines: [
        {
          articleCode: "W3",
          productName: "Wiper Rags",
          quantity: 2,
          pricePerBale: "0",
          productionPricePerBale: "0",
          pricingMode: "per_kg",
          pricePerKg: "0",
        },
        {
          articleCode: "X9",
          productName: "Loose Item",
          quantity: 1,
          pricePerBale: "0",
          productionPricePerBale: "0",
          pricingMode: "per_bale",
        },
      ],
      sendToLoading: false,
      containerNames: [],
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("fills catalogue production prices only for products that have one", async () => {
    const { model } = openModel();
    await productsLoaded(model);
    act(() => model().setSellingPrices({ X9: "7" }));
    act(() => model().applyCatalogProductionPrice());

    expect(model().sellingPrices).toEqual({ A1: "30", X9: "7" });
  });

  it("numbers added containers from one when the count was cleared", () => {
    const { model } = openModel();
    act(() => model().setContainerCount(""));
    act(() => model().addContainer());
    expect(model().containerNames).toEqual(["Container 1", "Container 2"]);
    expect(model().containerCount).toBe("2");

    act(() => model().setContainerCount(""));
    act(() => model().removeContainer(1));
    expect(model().containerNames).toEqual(["Container 1"]);
    // The count never drops below one container.
    expect(model().containerCount).toBe("1");
  });

  it("ignores Ctrl+S while the drawer is closed", async () => {
    const { page, model } = openModel({ open: false });
    await page.user.keyboard("{Control>}s{/Control}");

    expect(model().errors).toEqual({});
    expect(page.writes()).toEqual([]);
  });
});
