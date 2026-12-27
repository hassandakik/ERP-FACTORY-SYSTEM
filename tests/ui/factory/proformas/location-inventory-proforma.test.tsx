/**
 * Location Inventory → proforma mode: pick bales from one location, finalize them
 * into a new proforma (or replace an existing proforma's lines) with the exact request.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import FactoryLocationInventory from "@/pages/factory/factory-location-inventory/FactoryLocationInventory";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const INVENTORY = [
  {
    productId: 7,
    productName: "Shirts",
    articleCode: "SH-1",
    categoryId: 10,
    category: "Tops",
    baleCount: 10,
    loadingCount: 2,
    totalWeight: 450,
    totalCost: 80,
    productionPrice: 8,
    sellingPrice: "12",
  },
  {
    productId: 8,
    productName: "Pants",
    articleCode: "PT-1",
    categoryId: 20,
    category: "Bottoms",
    baleCount: 4,
    loadingCount: 0,
    totalWeight: 200,
    totalCost: 36,
    productionPrice: 9,
    sellingPrice: "15",
  },
];
const BULK_URL = "/api/factory/customer-proformas/bulk";
const EDIT_LINK = "?editProformaId=50&editProformaName=PF%2050&editCustomerId=1";

function openInventory(options: RenderPageOptions & { search?: string } = {}) {
  const { search = "", ...rest } = options;
  // Edit links carry the proforma in the browser address.
  window.history.replaceState(null, "", "/factory/location-inventory" + search);
  return renderPage(<FactoryLocationInventory />, {
    route: "/factory/location-inventory" + search,
    appMode: "factory",
    company: { companyType: "factory" },
    ...rest,
    api: (api) => {
      api.get("/api/locations", [{ id: 11, name: "Main", code: "MN" }]);
      api.get("/api/factory/location-inventory/11", INVENTORY);
      api.get("/api/factory/location-inventory/11/available", INVENTORY);
      api.get("/api/factory/bale-products", []);
      api.get("/api/factory/categories", [
        { id: 10, name: "Tops" },
        { id: 20, name: "Bottoms" },
      ]);
      api.get("/api/factory/customers", [
        { id: 1, legalName: "Customer A" },
        { id: 2, legalName: "Customer B" },
      ]);
      api.get("/api/factory/customer-proformas", [
        {
          id: 50,
          name: "PF 50",
          destination: "MALI",
          lines: [{ articleCode: "PT-1", quantity: 2, pricePerBale: "14", productName: "Pants" }],
        },
      ]);
      api.post(BULK_URL, { id: 60 });
      api.put("/api/factory/customer-proformas/:id/replace-lines", { id: 50 });
      rest.api?.(api);
    },
  });
}

async function selectEverything(page: ReturnType<typeof openInventory>) {
  await page.user.click(await screen.findByTestId("row-location-11"));
  await page.user.click(await screen.findByTestId("button-toggle-proforma-mode"));
  await page.user.click(await screen.findByTestId("button-select-all"));
}

async function finalize(page: ReturnType<typeof openInventory>) {
  await page.user.click(screen.getByTestId("button-finalize-proforma-bar"));
  return screen.findByRole("dialog");
}

afterEach(() => vi.useRealTimers());

describe("Location inventory proforma", () => {
  it("saves the selected bales as a new inactive proforma for the chosen customer", async () => {
    const page = openInventory();
    await selectEverything(page);
    await page.user.clear(screen.getByTestId("input-qty-7"));
    await page.user.type(screen.getByTestId("input-qty-7"), "3");
    expect(screen.queryByTestId("button-apply-production-price")).toBeNull();
    await page.user.click(screen.getByTestId("button-apply-selling-price"));
    expect(screen.getByTestId("input-price-7")).toHaveValue("12");

    const box = within(await finalize(page));
    expect(box.getByText("Items (2 selected, 7 bales)")).toBeInTheDocument();
    await page.user.clear(box.getByTestId("input-finalize-price-8"));
    await page.user.type(box.getByTestId("input-finalize-price-8"), "16.5");
    // 3 × 12 + 4 × 16.50 = 102.00
    expect(box.getByText("Grand Total").closest("tr")).toHaveTextContent("Grand Total7$ 102");
    expect(box.getByTestId("button-save-proforma")).toBeDisabled();
    await page.user.type(box.getByTestId("input-proforma-name"), " Main pick ");
    await page.user.type(box.getByPlaceholderText("e.g. L'SHI, MALI, KINSHASA"), "MALI");
    await page.user.type(box.getByTestId("input-search-customers"), "b");
    await page.user.click(box.getByTestId("row-customer-2"));
    await page.user.click(box.getByTestId("button-save-proforma"));

    await waitFor(() => expect(page.sent("POST", BULK_URL)).toHaveLength(1));
    expect(page.sent("POST", BULK_URL)[0]).toEqual({
      customerId: 2,
      name: "Main pick",
      destination: "MALI",
      isActive: false,
      lines: [
        { articleCode: "PT-1", productName: "Pants", quantity: 4, pricePerBale: "16.5" },
        { articleCode: "SH-1", productName: "Shirts", quantity: 3, pricePerBale: "12" },
      ],
    });
    expect(await screen.findByText(/saved with 2 items, 7 bales/)).toHaveTextContent(
      'Proforma " Main pick " saved with 2 items, 7 bales.'
    );
  });

  it("reports failed exports of the saved proforma and resets when done", async () => {
    const page = openInventory({
      api: (api) => {
        api.get("/api/factory/customer-proformas/60/export/excel", respond(500, { message: "Excel broke" }));
        api.get("/api/factory/customer-proformas/60/export/pdf", respond(500, { message: "PDF broke" }));
      },
    });
    await selectEverything(page);
    const box = within(await finalize(page));
    await page.user.type(box.getByTestId("input-proforma-name"), "PF");
    await page.user.type(box.getByPlaceholderText("e.g. L'SHI, MALI, KINSHASA"), "MALI");
    await page.user.click(box.getByTestId("row-customer-1"));
    await page.user.click(box.getByTestId("button-save-proforma"));
    await screen.findByText("Proforma Saved");

    await page.user.click(screen.getByTestId("button-export-proforma"));
    await page.user.click(await screen.findByTestId("button-export-excel"));
    expect(await screen.findByText("Excel broke")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-export-proforma"));
    await page.user.click(await screen.findByTestId("button-export-pdf"));
    expect(await screen.findByText("PDF broke")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-done-proforma"));
    await waitFor(() => expect(screen.queryByTestId("button-select-all")).toBeNull());
  });

  it("warns before saving more bales than the location holds", async () => {
    const page = openInventory();
    await selectEverything(page);
    await page.user.clear(screen.getByTestId("input-qty-8"));
    await page.user.type(screen.getByTestId("input-qty-8"), "9");
    await page.user.click(screen.getByTestId("button-finalize-proforma-bar"));
    expect(await screen.findByTestId("text-overload-warning-title")).toBeInTheDocument();
    expect(screen.getByTestId("row-overload-PT-1")).toHaveTextContent("9");
    await page.user.click(screen.getByTestId("button-overload-proceed"));

    const box = within(await screen.findByRole("dialog", { name: "Finalize Proforma" }));
    await page.user.click(box.getByTestId("button-remove-finalize-7"));
    await page.user.type(box.getByTestId("input-proforma-name"), "Over");
    await page.user.type(box.getByPlaceholderText("e.g. L'SHI, MALI, KINSHASA"), "MALI");
    await page.user.click(box.getByTestId("row-customer-1"));
    await page.user.click(box.getByTestId("button-save-proforma"));
    await page.user.click(await screen.findByTestId("button-overload-proceed"));
    await waitFor(() =>
      expect(page.sent("POST", BULK_URL)).toEqual([
        {
          customerId: 1,
          name: "Over",
          destination: "MALI",
          isActive: false,
          lines: [{ articleCode: "PT-1", productName: "Pants", quantity: 9, pricePerBale: "15" }],
        },
      ])
    );
  });

  it("refuses to finalize with nothing selected and reports a refused save", async () => {
    const page = openInventory({ api: (api) => api.post(BULK_URL, respond(400, { message: "Customer on hold" })) });
    await selectEverything(page);
    await page.user.click(screen.getByTestId("button-deselect-all"));
    expect(screen.queryByTestId("button-finalize-proforma-bar")).toBeNull();
    await page.user.click(screen.getByTestId("button-select-all"));
    const box = within(await finalize(page));
    await page.user.type(box.getByTestId("input-proforma-name"), "PF");
    await page.user.type(box.getByPlaceholderText("e.g. L'SHI, MALI, KINSHASA"), "MALI");
    await page.user.click(box.getByTestId("row-customer-1"));
    await page.user.click(box.getByTestId("button-save-proforma"));
    expect(await screen.findByText("Customer on hold")).toBeInTheDocument();
    await page.user.click(box.getByTestId("button-cancel-finalize"));
    expect(screen.getByTestId("button-select-all")).toBeInTheDocument();
  });

  it("adds a new customer while finalizing and saves the proforma for them", async () => {
    const page = openInventory({
      api: (api) => api.post("/api/factory/customers", { id: 77, legalName: "New Buyer" }),
    });
    await selectEverything(page);
    const box = within(await finalize(page));
    await page.user.type(box.getByTestId("input-search-customers"), "zzz");
    expect(box.getByText("No customers found")).toBeInTheDocument();
    await page.user.click(box.getByTestId("button-create-customer"));
    await page.user.type(box.getByTestId("input-new-customer-name"), "Typo");
    await page.user.click(box.getByTestId("button-cancel-new-customer"));
    await page.user.click(box.getByTestId("button-create-customer"));
    expect(box.getByTestId("input-new-customer-name")).toHaveValue("");
    expect(box.getByTestId("button-save-new-customer")).toBeDisabled();
    await page.user.type(box.getByTestId("input-new-customer-name"), " New Buyer ");
    await page.user.click(box.getByTestId("button-save-new-customer"));
    expect(await screen.findByText("Customer created")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/customers")).toEqual([{ legalName: "New Buyer" }]);

    await page.user.type(box.getByTestId("input-proforma-name"), "PF");
    await page.user.type(box.getByPlaceholderText("e.g. L'SHI, MALI, KINSHASA"), "MALI");
    await page.user.click(box.getByTestId("button-save-proforma"));
    await waitFor(() => expect(page.sent("POST", BULK_URL)).toEqual([expect.objectContaining({ customerId: 77 })]));
  });

  it("keeps the new customer form open when the customer is refused", async () => {
    const page = openInventory({
      api: (api) => api.post("/api/factory/customers", respond(409, { message: "Customer exists" })),
    });
    await selectEverything(page);
    const box = within(await finalize(page));
    await page.user.click(box.getByTestId("button-create-customer"));
    await page.user.type(box.getByTestId("input-new-customer-name"), "Customer A");
    await page.user.click(box.getByTestId("button-save-new-customer"));
    expect(await screen.findByText("Customer exists")).toBeInTheDocument();
    expect(box.getByTestId("input-new-customer-name")).toHaveValue("Customer A");
  });

  it("changes ticks, quantities and prices line by line, on the page and while finalizing", async () => {
    const page = openInventory();
    await selectEverything(page);
    await page.user.clear(screen.getByTestId("input-price-7"));
    await page.user.type(screen.getByTestId("input-price-7"), "13");
    const box = within(await finalize(page));
    await page.user.clear(box.getByTestId("input-finalize-qty-7"));
    expect(box.getByText("Items (1 selected, 4 bales)")).toBeInTheDocument();
    await page.user.type(box.getByTestId("input-finalize-qty-7"), "2");
    // 2 × 13 + 4 × 15 = 86
    expect(box.getByText("Grand Total").closest("tr")).toHaveTextContent("Grand Total6$ 86");
  });

  it("replaces an existing proforma's lines from an edit link", async () => {
    const page = openInventory({ search: EDIT_LINK });
    await page.user.click(await screen.findByTestId("row-location-11"));
    await waitFor(() => expect(screen.getByTestId("input-qty-8")).toHaveValue("2"));
    expect(screen.getByTestId("input-price-8")).toHaveValue("14");
    await page.user.click(screen.getByRole("button", { name: /Update Proforma/ }));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/customer-proformas/50/replace-lines")).toEqual([
        { lines: [{ articleCode: "PT-1", productName: "Pants", quantity: 2, pricePerBale: "14" }] },
      ])
    );
    expect(await screen.findByText("Lines saved successfully")).toBeInTheDocument();
  });

  it("auto-saves an edited proforma shortly after a change", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const page = openInventory({ search: EDIT_LINK });
    await page.user.click(await screen.findByTestId("row-location-11"));
    await waitFor(() => expect(screen.getByTestId("input-qty-8")).toHaveValue("2"));
    await page.user.click(screen.getByTestId("button-proforma-autosave-toggle"));
    expect(window.localStorage.getItem("proforma-inventory-autosave")).toBe("true");
    await page.user.clear(screen.getByTestId("input-qty-8"));
    await page.user.type(screen.getByTestId("input-qty-8"), "3");
    expect(page.writes()).toEqual([]);
    await act(async () => {
      vi.advanceTimersByTime(2100);
    });
    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/customer-proformas/50/replace-lines")).toEqual([
        { lines: [{ articleCode: "PT-1", productName: "Pants", quantity: 3, pricePerBale: "14" }] },
      ])
    );
    expect(await screen.findByText("Proforma saved automatically")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-proforma-autosave-toggle"));
    expect(window.localStorage.getItem("proforma-inventory-autosave")).toBe("false");
  });

  it("gives View Only users no way to update a proforma from an edit link", async () => {
    const page = openInventory({ role: "View Only", search: EDIT_LINK });
    await page.user.click(await screen.findByTestId("row-location-11"));
    await waitFor(() => expect(screen.getByTestId("input-qty-8")).toHaveValue("2"));
    expect(screen.queryByTestId("button-finalize-proforma-bar")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});

it("excludes lost and loading bales from the removable inventory", async () => {
  const stock = [
    { ...INVENTORY[0], lostCount: 3, lostWeight: 135, availableBaleCount: 5, isInactive: true },
    { ...INVENTORY[1], articleCode: null, category: null, lostCount: 4, availableBaleCount: 0, sellingPrice: null },
    {
      ...INVENTORY[1],
      productId: 9,
      productName: "Legacy bales",
      articleCode: "LG-9",
      baleCount: 2,
      loadingCount: undefined,
      lostCount: 1,
      availableBaleCount: 1,
      sellingPrice: null,
    },
  ];
  const page = openInventory({
    api: (api) => {
      api.get("/api/factory/location-inventory/11", stock);
      api.get("/api/factory/location-inventory/11/available", stock);
    },
  });
  await page.user.click(await screen.findByTestId("row-location-11"));
  const row = await screen.findByTestId("row-product-7");
  expect(within(row).getByText("Inactive")).toBeInTheDocument();
  expect(row).toHaveTextContent("3 lost");
  expect(row).toHaveTextContent("5 available");
  await page.user.click(within(row).getByTestId("button-delete-product-7"));
  const dialog = await screen.findByRole("dialog", { name: "Remove Bales from Stock" });
  expect(dialog).toHaveTextContent("Current stock: 5 bale(s)");
  expect(within(dialog).getByTestId("input-delete-qty")).toHaveAttribute("max", "5");
  expect(within(dialog).getByTestId("input-delete-qty")).toHaveValue("1");
  expect(screen.queryByTestId("button-delete-product-8")).not.toBeInTheDocument();
  await page.user.keyboard("{Escape}");
  const legacy = screen.getByTestId("row-product-9");
  expect(legacy).toHaveTextContent("1 lost");
  expect(legacy).toHaveTextContent("1 available");
  await page.user.click(within(legacy).getByTestId("button-delete-product-9"));
  expect(await screen.findByRole("dialog", { name: "Remove Bales from Stock" })).toHaveTextContent(
    "Current stock: 1 bale(s)"
  );
  await page.user.keyboard("{Escape}");
  await page.user.click(within(legacy).getByTestId("link-product-9"));
  expect(page.path()).toBe("/factory/bale-product-history/9/11");
  expect(page.writes()).toEqual([]);
});
