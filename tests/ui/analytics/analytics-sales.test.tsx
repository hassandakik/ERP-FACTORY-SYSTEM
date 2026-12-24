/** Analytics: sales by location and container report (ERP), customer orders and POS (Factory). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { choose } from "../pageControls";
import { respond } from "../pageHarness";
import { openAnalytics, rowText, section } from "./analyticsPage";

afterEach(() => vi.restoreAllMocks());

const LOCATIONS = [
  { locationId: 2, locationName: "West", locationCode: "W", totalSales: 50.5, totalTransactions: 1, totalQuantity: 2 },
  { locationId: 1, locationName: "East", locationCode: "E", totalSales: 100, totalTransactions: 3, totalQuantity: 7 },
];
const SALE = {
  id: 5,
  voucherNumber: "POS-5",
  voucherDate: "2026-12-01",
  createdAt: "2026-12-01",
  description: null,
  customerName: "Kay",
  cashAccountName: "Till",
  totalAmount: 100,
  totalQuantity: 7,
  itemCount: 2,
  items: [],
};

describe("ERP sales by location", () => {
  it("lists locations by name with totals and opens a day of one location", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openAnalytics({
      api: (api) => {
        api.get("/api/financial/sales", LOCATIONS);
        api.get("/api/financial/sales/1/transactions", [SALE]);
      },
    });
    await section(page, "sales");
    const names = (await screen.findAllByRole("row")).slice(1).map((row) => row.textContent);
    expect(names[0]).toContain("East");
    expect(rowText(/^Total/)).toContain("Total | 9 | ");
    expect(rowText(/^Total/)).toContain("150.50 | 4");

    await page.user.click(within(screen.getByRole("row", { name: /East/ })).getByRole("button"));
    const dialog = await screen.findByRole("dialog", { name: "Sales Details - East" });
    expect(await within(dialog).findByText("Kay")).toBeInTheDocument();
    for (const period of ["Today", "This Month", "This Year"]) {
      await choose(page, within(dialog).getByRole("combobox", { name: "Period" }), period);
      await within(dialog).findByText("Kay");
    }
    const starts = page.api
      .callsTo("GET", "/api/financial/sales/1/transactions")
      .map((call) => call.query.get("startDate")?.slice(4) ?? null);
    expect(starts[0]).toBeNull();
    expect(starts[2]).toMatch(/-01$/);
    expect(starts[3]).toBe("-01-01");

    const row = within(dialog).getByTestId("location-sales-transaction-5");
    await page.user.click(within(row).getAllByRole("button")[0]);
    const url = new URL(String(open.mock.calls[0][0]), "http://x");
    expect(url.pathname).toBe("/sales-report/detail");
    expect(url.searchParams.get("startDate")).toBe("2026-12-01");
    expect(url.searchParams.get("locationId")).toBe("1");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends the chosen period, and both ends of a custom range", async () => {
    const page = openAnalytics();
    await section(page, "sales");
    for (const period of ["All Time", "Today", "This Year", "Custom Range"])
      await choose(page, "select-sales-period", period);
    const range = await screen.findByTestId("sales-location-range-filter");
    expect(range).toBeInTheDocument();
    const calls = page.api.callsTo("GET", "/api/financial/sales").map((call) => call.query);
    const today = calls.find((q) => q.get("startDate") && q.get("startDate") === q.get("endDate"));
    expect(today).toBeDefined();
    expect(calls.some((q) => q.get("startDate")?.endsWith("-01-01"))).toBe(true);
    expect(calls.some((q) => !q.get("startDate"))).toBe(true);
  });

  it("shows a failed load as a failure, in the list and in a location's sales", async () => {
    let fail = true;
    const page = openAnalytics({
      api: (api) => {
        api.get("/api/financial/sales", () => (fail ? respond(400, { message: "no" }) : LOCATIONS));
        api.get("/api/financial/sales/2/transactions", () => (fail ? respond(400, { message: "no" }) : []));
      },
    });
    await section(page, "sales");
    let retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No sales data available")).toBeNull();
    fail = false;
    await page.user.click(retry);
    const west = await screen.findByRole("row", { name: /West/ });
    fail = true;
    await page.user.click(within(west).getByRole("button"));
    retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No transactions found")).toBeNull();
    fail = false;
    await page.user.click(retry);
    expect(await screen.findByText("No transactions found")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

const COST = {
  duties: "10",
  officeCharges: "20",
  transportFees: "0",
  transferCharges: "0",
  additionalCharges: "0",
};
const container = (id: number, supplierName: string) => ({
  id,
  containerNumber: `CNT-${id}`,
  supplierId: id,
  supplierName,
  status: "Offloaded",
  importDate: "2026-12-01",
  offloadDate: "2026-12-02",
  itemsTotal: "100",
  chargesTotal: "5",
  grandTotal: "105",
  offloadingCharges: "30",
  chargeBreakdown: COST,
  totalContainerCost: "135",
  companyId: 1,
  companyName: "Main Co",
});

describe("ERP container report", () => {
  it("asks for the open company, filters by supplier and explains a container's cost", async () => {
    const page = openAnalytics({
      api: (api) => {
        api.get("/api/user/companies", [{ companyId: 7, companyName: "Second Co" }]);
        api.get("/api/reports/containers", { containers: [container(1, "Beta"), container(2, "Alpha")] });
      },
    });
    expect(page.api.callsTo("GET", "/api/reports/containers")).toHaveLength(0);
    await section(page, "containers");
    await page.user.click(await screen.findByRole("button", { name: "View cost breakdown for container CNT-1" }));
    expect(await screen.findByText("Container CNT-1 — cost breakdown")).toBeInTheDocument();
    expect(screen.getByText("Duties").parentElement).toHaveTextContent("10");
    await page.user.keyboard("{Escape}");

    await page.user.click(screen.getByRole("button", { name: "All Suppliers" }));
    await page.user.click(await screen.findByRole("button", { name: "Alpha", pressed: false }));
    expect(screen.queryByRole("button", { name: /container CNT-1/, hidden: true })).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Beta", pressed: false }));
    expect(screen.getByRole("button", { name: "2 suppliers", hidden: true })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Beta", pressed: true }));
    await page.user.click(screen.getByRole("button", { name: "All Suppliers", pressed: false }));
    await page.user.keyboard("{Escape}");

    await choose(page, screen.getByRole("combobox", { name: "Company" }), "Second Co");
    await choose(page, screen.getByRole("combobox", { name: "Status" }), "OTW");
    await choose(page, screen.getByRole("combobox", { name: "Company" }), "All Companies");
    await waitFor(() => {
      const calls = page.api.callsTo("GET", "/api/reports/containers").map((call) => call.query);
      expect(calls[0].get("specificCompanyId")).toBe("1");
      expect(calls.some((q) => q.get("specificCompanyId") === "7")).toBe(true);
      expect(calls[calls.length - 1].get("allCompanies")).toBe("true");
      expect(calls[calls.length - 1].get("status")).toBe("OTW");
    });
  });

  it("offers a retry when it cannot be loaded", async () => {
    let fail = true;
    const page = openAnalytics({
      api: (api) =>
        api.get("/api/reports/containers", () =>
          fail ? respond(400, { message: "no" }) : { containers: [container(1, "Beta")] }
        ),
    });
    await section(page, "containers");
    const retry = await screen.findByRole("button", { name: "Try again" });
    fail = false;
    await page.user.click(retry);
    expect(await screen.findByRole("button", { name: /container CNT-1/ })).toBeInTheDocument();
  });
});

const order = (orderId: number, extra: object) => ({
  orderId,
  invoiceNumber: `INV-${orderId}`,
  containerNumber: `BOX-${orderId}`,
  destination: "Lusaka",
  status: "FINALIZED",
  orderDate: "2026-12-01",
  totalBales: 10,
  totalWeightKg: 450.5,
  invoiceTotal: 1000,
  ...extra,
});
const customer = (customerId: number | null, customerName: string, orders: object[]) => ({
  customerId,
  customerName,
  invoiceCount: orders.length,
  totalBales: 10,
  totalWeightKg: 450.5,
  invoiceTotal: 1000,
  latestOrderDate: "2026-12-01",
  orders,
});
const ORDERS = {
  includeCharges: false,
  destinations: ["Lusaka", "Beira"],
  summary: { totalOrders: 4, uniqueCustomers: 3, totalBales: 30, totalWeightKg: 1351.5, totalInvoiceAmount: 3000 },
  rows: [
    customer(1, "Acme", [
      order(1, {}),
      order(2, { containerNumber: null, destination: " Beira ", status: "VERIFIED" }),
      order(3, { containerNumber: null, invoiceNumber: null, destination: null, status: "LOADING" }),
    ]),
    customer(2, "Beta", [order(4, {})]),
    customer(null, "", []),
  ],
  pagination: { page: 1, pageSize: 50, totalRows: 60, totalPages: 2 },
};
const totals = { sales: 2, totalAmount: "70", cashSales: "50", creditSales: "20", depositAmount: "5" };
const POS = {
  byCustomer: [
    { customerId: 1, customerName: "Acme", ...totals },
    { customerId: null, customerName: "", ...totals },
  ],
  grand: { customerId: null, customerName: "", ...totals, sales: 4, totalAmount: "140" },
};
const posSale = (id: number, extra: object) => ({
  id,
  saleNumber: `S-${id}`,
  txDate: "2026-12-01",
  customerId: 1,
  customerName: "Acme",
  paymentType: "CREDIT",
  totalAmount: "35",
  status: "POSTED",
  ...extra,
});

async function openFactorySales(orders: unknown = ORDERS, pos: unknown = POS) {
  const page = openAnalytics({
    appMode: "factory",
    api: (api) => {
      api.get("/api/factory/analytics/customer-orders", orders as object);
      api.get("/api/factory/analytics/pos-summary", pos as object);
      api.get("/api/factory/pos/sales", [
        posSale(1, {}),
        posSale(2, { status: "VOID" }),
        posSale(3, { customerId: null, customerName: null, paymentType: null }),
        posSale(4, { customerId: 2, customerName: "Other" }),
      ]);
      api.get("/api/factory/pos/sales/1", {
        ...posSale(1, {}),
        notes: "Collect Monday",
        items: [{ id: 9, productName: "Shirts", articleCode: "SH", quantity: 7, unitPrice: "5", totalAmount: "35" }],
      });
      api.get("/api/factory/pos/sales/3", { ...posSale(3, {}), items: [] });
    },
  });
  await section(page, "sales");
  return page;
}

describe("Factory customer orders", () => {
  it("opens a customer's invoices and carries the charges choice into the invoice", async () => {
    const page = await openFactorySales();
    const acme = await screen.findByTestId("button-expand-customer-1");
    expect(rowText(/Acme.*3 invoices/)).toContain("Multiple destinations");
    expect(rowText(/Beta.*1 invoice /)).toContain("Lusaka");
    expect(rowText(/Unknown customer/)).toContain("—");
    await page.user.click(acme);
    expect(rowText(/BOX-1/)).toMatch(/Invoice INV-1 \| Lusaka.*Finalized/);
    expect(rowText(/INV-2/)).toMatch(/Beira.*Verified/);
    expect(rowText(/Order #3/)).toMatch(/— \|.*Loading/);
    await page.user.click(screen.getByTestId("button-open-order-1"));
    expect(page.path()).toBe("/factory/sales/invoices/1?view=no-charges&from=analytics");
    await page.user.click(acme);
    expect(screen.queryByTestId("button-open-order-1")).toBeNull();
    await page.user.click(screen.getByTestId("button-toggle-factory-order-charges"));
    await page.user.click(await screen.findByTestId("button-expand-customer-1"));
    await page.user.click(screen.getByTestId("button-open-order-1"));
    expect(page.path()).toBe("/factory/sales/invoices/1?from=analytics");
  });

  it("pages, and goes back to the first page when a filter changes", async () => {
    const page = await openFactorySales((request: { query: URLSearchParams }) => ({
      ...ORDERS,
      pagination: { ...ORDERS.pagination, page: Number(request.query.get("page")) },
    }));
    await page.user.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText(/Page 2 of 2/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    await screen.findByText(/Page 1 of 2/);
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText(/Page 2 of 2/);
    await choose(page, "select-factory-order-destination", "Beira");
    await choose(page, "select-factory-order-status", "Loading");
    await screen.findByText(/Page 1 of 2/);
    const queries = page.api.callsTo("GET", "/api/factory/analytics/customer-orders").map((call) => call.query);
    const beira = queries.find((q) => q.get("destinationExact") === "Beira");
    expect(beira?.get("page")).toBe("1");
    const last = queries[queries.length - 1];
    // Another status can have other destinations, so that choice starts over.
    expect([last.get("status"), last.get("destinationExact"), last.get("page")]).toEqual(["LOADING", null, "1"]);
  });

  it("reports a failure without hiding the POS sales, and says when there are none", async () => {
    await openFactorySales(respond(400, { message: "no" }));
    expect(
      await screen.findByText("Could not load customer order analytics", {}, { timeout: 9000 })
    ).toBeInTheDocument();
    expect(screen.getByTestId("row-pos-customer-1")).toBeInTheDocument();
  });

  it("says when there are no orders or POS sales", async () => {
    await openFactorySales({ ...ORDERS, rows: [], pagination: { ...ORDERS.pagination, totalPages: 1 } }, {});
    expect(await screen.findByText("No customer invoices for this period")).toBeInTheDocument();
    expect(await screen.findByText("No factory POS sales data available")).toBeInTheDocument();
  });
});

describe("Factory POS by customer", () => {
  it("lists a customer's own sales, without void ones, and the items of each", async () => {
    const page = await openFactorySales();
    await page.user.click(await screen.findByTestId("button-pos-customer-1"));
    const dialog = await screen.findByRole("dialog", { name: "Acme — Sales Details" });
    await page.user.click(await within(dialog).findByTestId("row-pos-sale-1"));
    expect(await within(dialog).findByText("Shirts")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Collect Monday");
    for (const id of [2, 3, 4]) expect(within(dialog).queryByTestId(`row-pos-sale-${id}`)).toBeNull();
    await page.user.click(within(dialog).getByTestId("row-pos-sale-1"));
    expect(within(dialog).queryByText("Shirts")).toBeNull();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await page.user.click(screen.getByTestId("row-pos-customer-walk-in-1"));
    const walkIn = await screen.findByRole("dialog", { name: "Walk-in / Cash — Sales Details" });
    await page.user.click(await within(walkIn).findByTestId("row-pos-sale-3"));
    expect(await within(walkIn).findByText("No sale items found.")).toBeInTheDocument();
  });
});
