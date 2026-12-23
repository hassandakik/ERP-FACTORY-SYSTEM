/**
 * Customer Loading (Bales hub → Customer Loading): pick a customer, see which
 * products they have loaded before, filter them against free stock, draft
 * quantities and prices, and turn the selection into a proforma with the exact
 * request. A product's loading history opens from its Loaded badge.
 */
import { screen, waitFor, within } from "@testing-library/react";
import CustomerLoading from "@/pages/factory/bales-hub/CustomerLoading";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { PRODUCTS, loading, today } from "./customerLoadingFixtures";

function openCustomerLoading(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<CustomerLoading />, {
    appMode: "factory",
    route: "/factory/bales",
    ...rest,
    api: (fake) => {
      fake.get("/api/factory/customers", [
        { id: 8, legalName: "Lusaka Traders", code: "LT" },
        { id: 9, legalName: "Kitwe Wholesale", code: null },
      ]);
      fake.get(PRODUCTS, loading);
      fake.get("/api/factory/v5/stock-allocation", {
        rows: [
          { articleCode: "shirt-a", freeToPromise: 12 },
          { articleCode: "KIDS", freeToPromise: 0 },
          { articleCode: "C3", freeToPromise: -2 },
        ],
      });
      api?.(fake);
    },
  });
}

type Page = ReturnType<typeof openCustomerLoading>;

async function chooseCustomer(page: Page) {
  await page.user.click(await screen.findByRole("combobox", { name: "Customer" }));
  await page.user.click(await screen.findByRole("option", { name: "Lusaka Traders · LT" }));
  return screen.findByTestId("customer-loading-product-1");
}

function rowText(id: number) {
  return screen.getByTestId(`customer-loading-product-${id}`).textContent;
}

async function choose(page: Page, filter: string, option: string) {
  await page.user.click(screen.getByTestId(filter));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("Customer Loading", () => {
  it("asks for a customer first", async () => {
    const page = openCustomerLoading();
    expect(await screen.findByText("Choose a customer", { selector: "div" })).toBeInTheDocument();
    expect(page.api.callsTo("GET", PRODUCTS)).toEqual([]);
  });

  it("shows the customer's products with loading history and free stock", async () => {
    const page = openCustomerLoading();
    await chooseCustomer(page);
    expect(page.api.callsTo("GET", PRODUCTS)[0].query.get("customerId")).toBe("8");
    expect(screen.getByText("33.3%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Product coverage" })).toHaveAttribute("aria-valuenow", "33.3");
    await waitFor(() => expect(rowText(1)).toContain("12Loaded · 3"));
    expect(rowText(1)).toMatch(/^SHIRT-AMixed shirtsقمصانClothing50 kg8012Loaded · 3301,500.*2026/);
    expect(rowText(2)).toContain("KIDSKids wear—Clothing25 kg1000Never loaded00Never");
    expect(rowText(3)).toContain("C3Shoes");
    expect(rowText(3)).toContain("-2Never loaded");
  });

  it("drafts a proforma from quantities and prices and creates it with the exact request", async () => {
    const page = openCustomerLoading({
      api: (api) => api.post("/api/factory/customer-proformas/bulk", { id: 70, name: "PF Lusaka" }),
    });
    await chooseCustomer(page);
    await page.user.type(screen.getByRole("textbox", { name: "Quantity for Mixed shirts" }), "1x0");
    await page.user.click(screen.getByRole("checkbox", { name: "Select Kids wear" }));
    const price = screen.getByRole("textbox", { name: "Price for Kids wear" });
    await page.user.clear(price);
    await page.user.type(price, "90.5");
    expect(screen.getByText("ready products").parentElement).toHaveTextContent(
      "2 ready products11 bales525 kg890.5 total"
    );

    await page.user.click(screen.getByRole("button", { name: "Create Proforma" }));
    const dialog = await screen.findByRole("dialog", { name: "Review Proforma" });
    expect(within(dialog).getByLabelText("Proforma Name")).toHaveValue(`Lusaka Traders - ${today}`);
    expect(within(dialog).getByText("Grand Total").closest("tr")).toHaveTextContent("Grand Total11525890.5");
    const create = within(dialog).getByRole("button", { name: "Create Proforma" });
    expect(create).toBeDisabled();
    await page.user.type(within(dialog).getByLabelText(/Destination/), " MALI ");
    await page.user.click(create);

    await waitFor(() => expect(page.sent("POST", "/api/factory/customer-proformas/bulk")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/customer-proformas/bulk")[0]).toEqual({
      customerId: 8,
      name: `Lusaka Traders - ${today}`,
      destination: "MALI",
      isActive: true,
      lines: [
        {
          articleCode: "SHIRT-A",
          productName: "Mixed shirts",
          quantity: 10,
          pricePerBale: "80",
          productionPricePerBale: "60",
          pricingMode: "per_bale",
        },
        {
          articleCode: "KIDS",
          productName: "Kids wear",
          quantity: 1,
          pricePerBale: "90.5",
          productionPricePerBale: "0",
          pricingMode: "per_bale",
        },
      ],
    });
    expect(await screen.findByText("PF Lusaka was created successfully.")).toBeInTheDocument();
    expect(screen.queryByText("ready products")).toBeNull();
  });

  it("will not create a proforma from a line with an invalid price", async () => {
    const page = openCustomerLoading();
    await chooseCustomer(page);
    await page.user.click(screen.getByRole("checkbox", { name: "Select Shoes" }));
    const price = screen.getByRole("textbox", { name: "Price for Shoes" });
    await page.user.clear(price);
    await page.user.type(price, "-5");
    expect(screen.getByText("Fix selected lines before creating")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Proforma" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("Fix selected lines before creating")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("explains a refused proforma and keeps the review open", async () => {
    const page = openCustomerLoading({
      api: (api) =>
        api.post("/api/factory/customer-proformas/bulk", respond(409, { message: "Customer has an active proforma" })),
    });
    await chooseCustomer(page);
    await page.user.click(screen.getByRole("checkbox", { name: "Select visible products" }));
    expect(screen.getByText("ready products").parentElement).toHaveTextContent(
      "3 ready products3 bales115 kg300 total"
    );
    await page.user.click(screen.getByRole("button", { name: "Create Proforma" }));
    const dialog = await screen.findByRole("dialog", { name: "Review Proforma" });
    await page.user.type(within(dialog).getByLabelText(/Destination/), "KINSHASA");
    await page.user.click(within(dialog).getByRole("button", { name: "Create Proforma" }));
    expect(await screen.findByText("Customer has an active proforma")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Review Proforma" })).toBeInTheDocument();
  });

  it("filters by search, status and free stock", async () => {
    const page = openCustomerLoading();
    await chooseCustomer(page);
    await page.user.type(screen.getByTestId("customer-loading-search"), "kids");
    expect(screen.queryByTestId("customer-loading-product-1")).toBeNull();
    expect(screen.getByTestId("customer-loading-product-2")).toBeInTheDocument();
    await choose(page, "customer-loading-zero-stock-filter", "Hide 0");
    expect(await screen.findByText("No products match the current filters.")).toBeInTheDocument();

    await page.user.clear(screen.getByTestId("customer-loading-search"));
    await choose(page, "customer-loading-negative-stock-filter", "Hide Negative");
    expect(screen.queryByTestId("customer-loading-product-3")).toBeNull();
    await choose(page, "customer-loading-status-filter", "Never loaded");
    expect(screen.queryByTestId("customer-loading-product-1")).toBeNull();
  });

  it("narrows by category and weight, and steps between quantities with the arrow keys", async () => {
    const page = openCustomerLoading();
    await chooseCustomer(page);
    const quantity = (name: string) => screen.getByRole("textbox", { name: `Quantity for ${name}` });
    quantity("Mixed shirts").focus();
    await page.user.keyboard("{ArrowDown}");
    expect(quantity("Kids wear")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}{ArrowUp}");
    expect(quantity("Mixed shirts")).toHaveFocus();
    await page.user.click(screen.getByRole("combobox", { name: "Category" }));
    await page.user.click(await screen.findByRole("option", { name: "Clothing" }));
    await waitFor(() => expect(screen.queryByTestId("customer-loading-product-3")).toBeNull());
    await page.user.click(screen.getByRole("combobox", { name: "Weight" }));
    await page.user.click((await screen.findAllByRole("option"))[1]);
    await waitFor(() => expect(screen.getAllByTestId(/^customer-loading-product-/)).toHaveLength(1));
  });

  it("opens a loaded product's history", async () => {
    const page = openCustomerLoading({
      api: (api) =>
        api.get("/api/factory/customer-loading/history", {
          customer: { id: 8, legalName: "Lusaka Traders" },
          product: { id: 1, code: "C1", articleCode: "SHIRT-A", name: "Mixed shirts" },
          history: [
            {
              sessionId: 20,
              invoiceId: 15,
              status: "COMPLETED",
              truckNo: "ABZ 1234",
              driverName: "Mwila",
              startedAt: null,
              completedAt: "2026-11-02T10:00:00Z",
              balesLoaded: 12,
              kgLoaded: 600.5,
              lastScanAt: null,
            },
          ],
        }),
    });
    await chooseCustomer(page);
    await page.user.click(screen.getByText("Loaded · 3"));
    const dialog = await screen.findByRole("dialog", { name: "Mixed shirts · Loading History" });
    expect(await within(dialog).findByRole("link", { name: /Invoice #15/ })).toHaveAttribute(
      "href",
      "/factory/sales/invoices/15"
    );
    expect(within(dialog).getByText("ABZ 1234").closest("tr")).toHaveTextContent("ABZ 1234Mwila12600.5COMPLETED");
    const call = page.api.callsTo("GET", "/api/factory/customer-loading/history")[0];
    expect([call.query.get("customerId"), call.query.get("productId")]).toEqual(["8", "1"]);
  });

  it("hides a column and remembers the choice", async () => {
    const page = openCustomerLoading();
    await chooseCustomer(page);
    await page.user.click(screen.getByTestId("customer-loading-columns-button"));
    const dialog = await screen.findByRole("dialog", { name: "Visible Columns" });
    await page.user.click(within(dialog).getByRole("checkbox", { name: "Arabic Name" }));
    expect(screen.queryByRole("columnheader", { name: "Arabic Name" })).toBeNull();
    expect(
      JSON.parse(window.localStorage.getItem("factory.customer-loading.visible-columns.v1") ?? "[]")
    ).not.toContain("arabicName");
  });

  it("shows why the products could not load", async () => {
    const page = openCustomerLoading({
      api: (api) => api.get(PRODUCTS, respond(500, { message: "Loading report offline" })),
    });
    await page.user.click(await screen.findByRole("combobox", { name: "Customer" }));
    await page.user.click(await screen.findByRole("option", { name: "Lusaka Traders · LT" }));
    expect(await screen.findByText("Loading report offline")).toBeInTheDocument();
  });

  it("lets a view-only role browse without creating proformas", async () => {
    const page = openCustomerLoading({ role: "View Only" });
    await chooseCustomer(page);
    await page.user.click(screen.getByRole("checkbox", { name: "Select Kids wear" }));
    expect(screen.getByText("ready products")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create Proforma" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
