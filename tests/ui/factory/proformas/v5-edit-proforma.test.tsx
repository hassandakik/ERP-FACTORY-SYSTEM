/**
 * Full-page V5 Edit Proforma: loads the proforma over the allocation snapshot,
 * totals the visible lines, and saves exactly the header and line changes made.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { ALLOCATION_URL, openEdit, snapshot, tile } from "./v5ProformaPage";

const EDIT_ROUTE = "/factory/invoicing/proformas/40/edit?customerId=5";
const PROFORMA = {
  id: 40,
  customerId: 5,
  companyId: 1,
  name: "PF Edit",
  destination: "MALI",
  isActive: true,
  lines: [
    {
      id: 401,
      articleCode: "A1",
      productName: "Alpha Bales",
      quantity: 4,
      pricePerBale: "40",
      pricingMode: "per_bale",
      pricePerKg: null,
    },
    {
      id: 402,
      articleCode: "B2",
      productName: "Beta Bales",
      quantity: 2,
      pricePerBale: "0",
      pricingMode: "per_kg",
      pricePerKg: "1.1",
    },
    {
      id: 403,
      articleCode: "W3",
      productName: "Wiper Rags",
      quantity: 1,
      pricePerBale: "5",
      pricingMode: "per_bale",
      pricePerKg: null,
    },
  ],
};

function proformaApi(extra?: (api: FakeApi) => void) {
  return (api: FakeApi) => {
    api.get("/api/factory/customer-proformas/40", PROFORMA);
    api.get("/api/factory/customer-price-lists/:id", [{ article_code: "Z4", price_per_bale: "12" }]);
    api.put("/api/factory/customer-proformas/40", { id: 40 });
    extra?.(api);
  };
}

async function openLoaded(extra?: (api: FakeApi) => void) {
  const page = openEdit(EDIT_ROUTE, { api: proformaApi(extra) });
  await waitFor(() => expect(screen.getByLabelText(/Proforma Name/)).toHaveValue("PF Edit"));
  return page;
}

describe("V5 Edit Proforma page", () => {
  it("fills the form from the proforma and totals its lines", async () => {
    await openLoaded();
    expect(screen.getByLabelText(/Destination/)).toHaveValue("MALI");
    expect(screen.getByTestId("input-edit-v5-qty-A1")).toHaveValue("4");
    expect(screen.getByTestId("input-edit-v5-kgprice-B2")).toHaveValue("1.1");
    // A wiper line already on the proforma stays visible.
    expect(screen.getByTestId("row-v5-edit-W3")).toBeInTheDocument();
    expect(tile("Total Products")).toBe("4");
    expect(tile("Qty / Container")).toBe("7");
    // 4 × 50 kg + 2 × 60.5 kg; W3 has no weight.
    expect(tile("Total KG")).toBe("321");
    // 4 × 40 + 2 × 60.5 × 1.1 + 1 × 5 = 298.10
    expect(tile("Total Value")).toBe("298.1");
    expect(screen.getByText("Totals").closest("tr")).toHaveTextContent("$298.10");
    await waitFor(() => expect(screen.getByTestId("input-edit-v5-price-Z4")).toHaveValue("12"));
  });

  it("saves the header and only the lines that changed, then returns to the proforma", async () => {
    const page = await openLoaded();
    await waitFor(() => expect(screen.getByTestId("input-edit-v5-price-Z4")).toHaveValue("12"));
    await page.user.clear(screen.getByLabelText(/Proforma Name/));
    await page.user.type(screen.getByLabelText(/Proforma Name/), " PF Edited ");
    await page.user.click(screen.getByTestId("switch-edit-v5-proforma-active"));
    await page.user.clear(screen.getByTestId("input-edit-v5-qty-A1"));
    await page.user.type(screen.getByTestId("input-edit-v5-qty-A1"), "6");
    await page.user.click(screen.getByTestId("button-edit-v5-clear-B2"));
    await page.user.type(screen.getByTestId("input-edit-v5-qty-Z4"), "1");
    await page.user.click(screen.getByTestId("button-edit-v5-save"));

    await waitFor(() => expect(page.writes()).toHaveLength(1));
    // One request, so the server saves the header and every line, or none of them.
    expect(page.writes()).toEqual([
      {
        method: "PUT",
        path: "/api/factory/customer-proformas/40",
        body: {
          name: "PF Edited",
          destination: "MALI",
          isActive: false,
          lines: {
            create: [
              {
                articleCode: "Z4",
                productName: "Zero Item",
                quantity: 1,
                pricePerBale: "12",
                productionPricePerBale: "0",
                pricingMode: "per_bale",
                pricePerKg: null,
              },
            ],
            update: [{ id: 401, quantity: 6, pricePerBale: "40", pricingMode: "per_bale", pricePerKg: null }],
            remove: [402],
          },
        },
      },
    ]);
    expect(await screen.findByText("All changes saved.")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/invoicing?tab=proformas&customerId=5&expandProformaId=40");
  });

  it("re-prices a per-kg line with Ctrl+S", async () => {
    const page = await openLoaded();
    await page.user.clear(screen.getByTestId("input-edit-v5-kgprice-B2"));
    await page.user.type(screen.getByTestId("input-edit-v5-kgprice-B2"), "1.25");
    await page.user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(page.writes()).toHaveLength(1));
    expect(page.writes()[0].body).toMatchObject({
      lines: {
        create: [],
        update: [{ id: 402, quantity: 2, pricePerBale: "0", pricingMode: "per_kg", pricePerKg: "1.25" }],
        remove: [],
      },
    });
  });

  it("sends no lines when only the name changed", async () => {
    const page = await openLoaded();
    await page.user.type(screen.getByLabelText(/Proforma Name/), " B");
    await page.user.click(screen.getByTestId("button-edit-v5-save"));
    await waitFor(() => expect(page.writes()).toHaveLength(1));
    expect(page.writes()[0].body).toEqual({ name: "PF Edit B", destination: "MALI", isActive: true });
  });

  it("will not save without a destination or a name", async () => {
    const page = await openLoaded();
    await page.user.clear(screen.getByLabelText(/Destination/));
    await page.user.click(screen.getByTestId("button-edit-v5-save"));
    expect(await screen.findByText("Select a destination before saving this proforma")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await page.user.clear(screen.getByLabelText(/Proforma Name/));
    expect(screen.getByTestId("button-edit-v5-save")).toBeDisabled();
    await page.user.keyboard("{Control>}s{/Control}");
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused save and stays on the page", async () => {
    const page = await openLoaded((api) =>
      api.put("/api/factory/customer-proformas/40", respond(409, { message: "Proforma is invoiced" }))
    );
    await page.user.click(screen.getByTestId("button-edit-v5-save"));
    expect(await screen.findByText("Proforma is invoiced")).toBeInTheDocument();
    expect(page.path()).toBe(EDIT_ROUTE);
    await page.user.click(screen.getByTestId("button-edit-v5-cancel"));
    expect(page.path()).toBe("/factory/invoicing?tab=proformas&customerId=5&expandProformaId=40");
  });

  it("explains a proforma that cannot be loaded and retries it", async () => {
    const page = openEdit(EDIT_ROUTE, {
      api: proformaApi((api) => api.get("/api/factory/customer-proformas/40", respond(500, { message: "x" }))),
    });
    expect(await screen.findByText("Could not load this proforma: Failed to load proforma")).toBeInTheDocument();
    page.api.get("/api/factory/customer-proformas/40", PROFORMA);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByLabelText(/Proforma Name/)).toHaveValue("PF Edit"));
  });

  it("explains an allocation snapshot that cannot be loaded and retries it", async () => {
    const page = openEdit("/factory/stock-allocation-v5/proformas/40/edit", {
      api: proformaApi((api) => api.get(ALLOCATION_URL, respond(503, { message: "Allocation busy" }))),
    });
    expect(await screen.findByText("Allocation busy", {}, { timeout: 6000 })).toBeInTheDocument();
    page.api.get(ALLOCATION_URL, snapshot());
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("page-edit-proforma-v5")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-v5-edit-back"));
    expect(page.path()).toBe("/factory/stock-allocation-v5?proformaId=40");
  });

  it("rejects an invalid proforma id without loading anything", async () => {
    const page = openEdit("/factory/stock-allocation-v5/proformas/abc/edit");
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid proforma ID.");
    expect(page.api.callsTo("GET", ALLOCATION_URL)).toHaveLength(0);
    await page.user.click(screen.getByRole("button", { name: /Back to Stock Allocation/ }));
    expect(page.path()).toBe("/factory/stock-allocation-v5");
  });

  it("keeps View Only users out of the editor", async () => {
    const page = openEdit(EDIT_ROUTE, { role: "View Only" });
    expect(screen.getByTestId("page-v5-edit-denied")).toBeInTheDocument();
    expect(page.api.callsTo("GET", ALLOCATION_URL)).toHaveLength(0);
    await page.user.click(screen.getByRole("button", { name: /Back to Invoicing/ }));
    expect(page.path()).toBe("/factory/invoicing?tab=proformas&customerId=5&expandProformaId=40");
    expect(page.writes()).toEqual([]);
  });
});
