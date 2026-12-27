import type { ReactElement } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route } from "wouter";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { StockOTWContent } from "@/pages/stockotw/StockOTWContent";
import StockItemDetail from "@/pages/StockItemDetail";
import Agents from "@/pages/agents/Agents";
import Containers from "@/pages/containers-page/Containers";
import SalesReportDetail from "@/pages/salesreportdetail/SalesReportDetail";
import FactoryContainers from "@/pages/factory/factory-containers/FactoryContainers";
import FactoryCustomerStatement from "@/pages/factory/factorycustomerstatement/FactoryCustomerStatement";
import FactorySheetsAndSacks from "@/pages/factory/factorysheetsandsacks/FactorySheetsAndSacks";
import PropertyRentalPage from "@/pages/properties/PropertyRentalPage";
import { installFakeApi, respond } from "./fakeApi";
import { renderWithProviders } from "./helpers";

vi.mock("@/contexts/CompanyContext", () => {
  const company = { selectedCompany: { id: 1, name: "Test Co", role: "Developer", companyType: "erp" } };
  return { useCompany: () => company, useOptionalCompany: () => company };
});

const factoryAccess: FactoryMyAccess = {
  companyId: 1,
  companyName: "Test Co",
  fullAccess: true,
  pageKeys: [],
  hasErpAccess: true,
  hasFactoryAccess: true,
  hiddenCostFields: [],
  hideAllCosts: false,
};

function mount(page: ReactElement, mode: "erp" | "factory" = "erp") {
  return renderWithProviders(
    <AppModeProvider mode={mode}>
      <CurrencyProvider>
        <DateFormatProvider>{page}</DateFormatProvider>
      </CurrencyProvider>
    </AppModeProvider>
  );
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  localStorage.clear();
});

const listCases = [
  {
    name: "sales detail",
    path: "/sales-report/detail?startDate=2026-08-20&endDate=2026-08-21&locationId=8",
    endpoint: "/api/sales-report",
    page: <SalesReportDetail />,
    empty: "No sales data found for this period.",
    error: "Could not load sales details",
    mode: "erp",
  },
  {
    name: "shop rentals",
    path: "/erp/rental/shops",
    endpoint: "/api/erp/rental/units",
    page: <PropertyRentalPage rentalModule="ERP" unitType="SHOP" testIdPrefix="test-shops" />,
    empty: "No shops yet. Add your first unit above.",
    error: "Could not load rental units",
    mode: "erp",
  },
  {
    name: "warehouse rentals",
    path: "/erp/rental/warehouses",
    endpoint: "/api/erp/rental/units",
    page: <PropertyRentalPage rentalModule="ERP" unitType="WAREHOUSE" testIdPrefix="test-warehouses" />,
    empty: "No warehouses yet. Add your first unit above.",
    error: "Could not load rental units",
    mode: "erp",
  },
  {
    name: "factory containers",
    path: "/factory/containers",
    endpoint: "/api/factory/containers",
    page: <FactoryContainers />,
    empty: "No containers currently on the way.",
    error: "Could not load factory containers",
    mode: "factory",
  },
  {
    name: "sheets and sacks",
    path: "/factory/sheets-sacks",
    endpoint: "/api/factory/sheets-sacks",
    page: <FactorySheetsAndSacks />,
    empty: "No items yet. Add your first sheet or sack.",
    error: "Could not load sheets and sacks",
    mode: "factory",
  },
] as const;

it.each(listCases)(
  "retries a failed $name request with the same filters",
  async ({ path, endpoint, page, empty, error, mode }) => {
    let reply = respond(503, { message: "Unavailable" });
    const api = installFakeApi()
      .get(endpoint, () => reply)
      .get("/api/factory/my-access", factoryAccess);
    window.history.replaceState({}, "", path);
    mount(page, mode);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(error);
    expect(screen.queryByText(empty)).toBeNull();
    if (endpoint === "/api/factory/sheets-sacks") expect(screen.queryByText("Total Sheets")).toBeNull();

    reply = respond(200, []);
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(empty)).toBeInTheDocument();
    expect(screen.queryByText(error)).toBeNull();
    const requests = api.callsTo("GET", endpoint);
    expect(requests.map((request) => request.url)).toEqual([requests[0].url, requests[0].url]);
    if (endpoint === "/api/sales-report") expect(requests[1].query.get("locationId")).toBe("8");
  }
);

function openAgentLedger(
  openingReply: () => ReturnType<typeof respond>,
  transactions: Parameters<ReturnType<typeof installFakeApi>["get"]>[1]
) {
  const account = {
    id: "agent-101",
    accountId: 101,
    type: "customer",
    code: "AG-1",
    name: "Alpha Agent",
    balance: 75,
    balanceSide: "Dr",
    openingBalance: 10,
    openingBalanceSide: "Dr",
    active: true,
  };
  return installFakeApi()
    .get("/api/accounts/all", [account])
    .get("/api/agent-accounts", [
      { id: 1, companyId: 1, accountId: account.id, accountType: account.type, accountName: account.name },
    ])
    .get("/api/accounts/customer/101/transactions", async (req) => {
      const reply = typeof transactions === "function" ? await transactions(req) : transactions;
      const rowsReply =
        reply && typeof reply === "object" && "__fakeResponse" in reply
          ? (reply as ReturnType<typeof respond>)
          : respond(200, reply);
      if (rowsReply.status !== 200)
        return respond(rowsReply.status, { message: "Could not load statement transactions" });
      const opening = openingReply();
      if (opening.status !== 200) return respond(opening.status, { message: "Could not load the opening balance" });
      if (!Array.isArray(rowsReply.body)) throw new Error("Invalid statement test fixture");
      const items = rowsReply.body.map((row) => ({ kind: "posted", row, memoIndex: null }));
      return {
        companyId: 1,
        snapshotToken: "agent-test",
        offset: 0,
        total: items.length,
        items,
        nextOffset: null,
        metadata: { opening: opening.body, postedCount: items.length, memoCount: 0 },
      };
    });
}

it("withholds ledger balances when transactions load but the opening balance fails", async () => {
  let openingReply = respond(503, { message: "Unavailable" });
  const api = openAgentLedger(
    () => openingReply,
    [
      {
        entryId: 1,
        voucherId: 91,
        debitAmount: "30",
        creditAmount: "0",
        narration: "Sale line",
        voucherNumber: "JV-91",
        voucherType: "Journal",
        voucherDate: "2026-08-20",
        voucherDescription: "Agent sale",
      },
    ]
  );
  mount(<Agents />);
  fireEvent.click(await screen.findByTestId("button-select-agent-agent-101"));

  const error = await screen.findByText("Could not load the opening balance");
  expect(screen.queryByTestId("row-opening-balance")).toBeNull();
  expect(screen.queryByTestId("row-closing-balance")).toBeNull();
  expect(screen.getByTestId("button-print")).toBeDisabled();

  openingReply = respond(200, { balance: 25 });
  fireEvent.click(within(error.closest('[role="alert"]') as HTMLElement).getByRole("button", { name: "Try again" }));
  expect(await screen.findByTestId("row-opening-balance")).toHaveTextContent(/\$\s*25\b/);
  expect(screen.getByTestId("row-voucher-91")).toHaveTextContent(/\$\s*55\b/);
  expect(api.callsTo("GET", "/api/accounts/customer/101/transactions").length).toBeGreaterThanOrEqual(2);
  expect(api.callsTo("GET", "/api/accounts/customer/101/pre-period-balance")).toHaveLength(0);
});

it("separates failed ledger transactions from a successful empty period", async () => {
  let reply = respond(503, { message: "Unavailable" });
  openAgentLedger(
    () => respond(200, { balance: 25 }),
    () => reply
  );
  mount(<Agents />);
  fireEvent.click(await screen.findByTestId("button-select-agent-agent-101"));

  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load statement transactions");
  expect(screen.queryByText("No transactions")).toBeNull();

  reply = respond(200, []);
  fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No transactions")).toBeInTheDocument();
  expect(screen.getByTestId("row-opening-balance")).toHaveTextContent(/\$\s*25\b/);
});

it("withholds cached ledger totals when the replacement complete snapshot fails", async () => {
  let failed = false;
  openAgentLedger(
    () => (failed ? respond(503) : respond(200, { balance: 25 })),
    () =>
      respond(200, [
        {
          entryId: 1,
          voucherId: 91,
          debitAmount: failed ? "90" : "30",
          creditAmount: "0",
          narration: "Sale line",
          voucherNumber: "JV-91",
          voucherType: "Journal",
          voucherDate: "2026-08-20",
        },
      ])
  );
  function RefreshLedger() {
    const client = useQueryClient();
    return (
      <button
        onClick={() =>
          void client.invalidateQueries({
            predicate: (query) => String(query.queryKey[0]).includes("/api/accounts/customer/101/"),
          })
        }
      >
        Refresh statement fixtures
      </button>
    );
  }
  mount(
    <>
      <Agents />
      <RefreshLedger />
    </>
  );
  fireEvent.click(await screen.findByTestId("button-select-agent-agent-101"));
  expect(await screen.findByTestId("row-opening-balance")).toHaveTextContent(/\$\s*25\b/);
  expect(screen.getByTestId("row-voucher-91")).toHaveTextContent(/\$\s*55\b/);
  failed = true;
  fireEvent.click(screen.getByRole("button", { name: "Refresh statement fixtures" }));
  const error = await screen.findByText("Could not load the opening balance");
  expect(screen.queryByTestId("row-opening-balance")).toBeNull();
  expect(screen.queryByTestId("row-closing-balance")).toBeNull();
  expect(screen.queryByTestId("row-voucher-91")).toBeNull();
  expect(screen.getByTestId("button-print")).toBeDisabled();
  failed = false;
  fireEvent.click(within(error.closest('[role="alert"]') as HTMLElement).getByRole("button", { name: "Try again" }));
  expect(await screen.findByTestId("row-opening-balance")).toHaveTextContent(/\$\s*25\b/);
});

it("disables only filtered Containers export until a list response succeeds", async () => {
  let reply = respond(503);
  installFakeApi()
    .get("/api/containers/active", () => reply)
    .get("/api/containers/sold", []);
  mount(<Containers />);
  const alert = await screen.findByRole("alert");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Export" }));
  expect(screen.getByRole("menuitem", { name: "Export Excel (Filtered)" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByRole("menuitem", { name: "Export All (Full)" })).not.toHaveAttribute("aria-disabled", "true");
  await user.keyboard("{Escape}");
  reply = respond(200, []);
  fireEvent.click(within(alert).getByRole("button", { name: "Retry loading containers" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  await user.click(screen.getByRole("button", { name: "Export" }));
  expect(screen.getByRole("menuitem", { name: "Export Excel (Filtered)" })).not.toHaveAttribute(
    "aria-disabled",
    "true"
  );
});

it("reserves Customer not found for a 404 and offers retry for a service error", async () => {
  let reply = respond(503, { message: "Unavailable" });
  installFakeApi()
    .get("/api/factory/customers/42/statement", () => reply)
    .get("/api/factory/my-access", factoryAccess);
  window.history.replaceState({}, "", "/factory/customers/42");
  mount(<Route path="/factory/customers/:id" component={FactoryCustomerStatement} />, "factory");

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Could not load the customer statement");
  expect(screen.queryByText("Customer not found")).toBeNull();

  reply = respond(404, { message: "Customer not found" });
  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Customer not found")).toBeInTheDocument();
});

it("retains the last valid sales report when a background refresh fails", async () => {
  let available = true;
  installFakeApi().get("/api/sales-report", () =>
    available
      ? [
          {
            id: 1,
            voucherId: 7,
            voucherNumber: "INV-7",
            voucherDate: "2026-08-20",
            locationId: 8,
            locationName: "Lusaka",
            stockItemId: 12,
            stockItemCode: "CTN",
            stockItemName: "Cotton Bale",
            quantity: "3",
            actualSellingPrice: "10",
            configuredSellingPrice: "10",
            costPrice: "7",
            totalSales: "30",
            totalCost: "21",
            totalConfiguredCost: 21,
            costProfit: "9",
            costProfitPercentage: 30,
            configuredProfit: 9,
            configuredProfitPercentage: 30,
            createdAt: "2026-08-20T08:00:00Z",
          },
        ]
      : respond(503)
  );
  window.history.replaceState({}, "", "/sales-report/detail?startDate=2026-08-20");

  function BackgroundRefresh() {
    const client = useQueryClient();
    return (
      <button onClick={() => void client.invalidateQueries({ queryKey: ["/api/sales-report?startDate=2026-08-20"] })}>
        Refresh cached sales
      </button>
    );
  }

  mount(
    <>
      <SalesReportDetail />
      <BackgroundRefresh />
    </>
  );
  expect((await screen.findAllByText("Cotton Bale")).length).toBeGreaterThan(0);
  available = false;
  fireEvent.click(screen.getByRole("button", { name: "Refresh cached sales" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Showing the last loaded sales details.");
  expect(screen.getAllByText("Cotton Bale").length).toBeGreaterThan(0);
});

it("withholds stock-on-the-way empty copy and partial totals when item loading fails", async () => {
  let reply = respond(503);
  installFakeApi()
    .get("/api/containers", [{ id: 1, status: "OTW", containerNumber: "ONE", grandTotal: "50" }])
    .get("/api/containers/otw-items", () => reply);
  mount(<StockOTWContent showCombined={false} onToggleCombined={() => undefined} />);

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Failed to load stock items");
  expect(screen.queryByText("No stock on the way")).toBeNull();
  expect(screen.queryByTestId("text-total-items")).toBeNull();

  reply = respond(200, { c: [], i: [] });
  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No stock on the way")).toBeInTheDocument();
});

it("distinguishes the stock detail endpoint's 404 from a failed details request", async () => {
  let reply = respond(503);
  installFakeApi()
    .get("/api/stock-items/light", [{ id: 42, name: "Cotton Bale" }])
    .get("/api/stock-items/42/details", () => reply);
  window.history.replaceState({}, "", "/stock-query/42");
  mount(<StockItemDetail />);

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Failed to load stock item details");
  expect(screen.queryByText("Stock item not found")).toBeNull();

  reply = respond(404);
  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Stock item not found")).toBeInTheDocument();
});
