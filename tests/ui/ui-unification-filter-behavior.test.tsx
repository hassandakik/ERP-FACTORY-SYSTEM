import type { ReactElement } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { PaginationBar } from "@/components/PaginationBar";
import { PeriodFilter } from "@/components/ui/period-filter";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import NetProfitDetails from "@/pages/netprofitdetails/NetProfitDetails";
import type { NetProfitData } from "@/pages/netprofitdetails/NetProfitDetailsTypes";
import FactoryKpis from "@/pages/factory/kpis/FactoryKpis";
import FactoryMasterBales from "@/pages/factory/bales-hub/FactoryMasterBales";
import FactoryStockQueryWorkspace from "@/pages/factory/stock-query-workspace/FactoryStockQueryWorkspace";
import FactorySupplierScoreboard from "@/pages/factory/supplier-hub/FactorySupplierScoreboard";
import FactoryWaste from "@/pages/factory/waste/FactoryWaste";
import { RefSacSalesReportTable } from "@/pages/factory/stock-query-workspace/RefSacReportTables";
import { MovementLog } from "@/pages/factory/factorysheetsandsacks/components/MovementLog";
import { IntercompanyLifecycleContent } from "@/pages/intercompany/IntercompanyLifecycle";
import { LinkedTradesEditorContent } from "@/pages/intercompany/LinkedTradesEditor";
import { useNormalIntercompanyVoucher } from "@/pages/vouchers/useNormalIntercompanyVoucher";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { MasterBaleOptions, MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import {
  summarizeRefSacSales,
  summarizeRefSacStock,
  type RefSacSaleRow,
  type RefSacStockReport,
} from "@shared/factoryRefSacReports";
import { installFakeApi } from "./fakeApi";
import { providersWrapper, renderWithProviders } from "./helpers";

const company = vi.hoisted(() => ({
  selectedCompany: { id: 4, name: "Test Factory", role: "Developer", companyType: "factory" },
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => company,
  useOptionalCompany: () => company,
}));

const factoryAccess: FactoryMyAccess = {
  companyId: 4,
  companyName: "Test Factory",
  fullAccess: true,
  pageKeys: [],
  hasErpAccess: true,
  hasFactoryAccess: true,
  hiddenCostFields: [],
  hideAllCosts: false,
};

function mount(component: ReactElement) {
  return renderWithProviders(
    <AppModeProvider mode="factory">
      <CurrencyProvider>
        <DateFormatProvider>{component}</DateFormatProvider>
      </CurrencyProvider>
    </AppModeProvider>
  );
}

beforeEach(() => {
  window.history.replaceState({}, "", "/factory");
  localStorage.clear();
  company.selectedCompany.companyType = "factory";
  vi.setSystemTime(new Date(2026, 6, 15, 12));
});

afterEach(() => vi.useRealTimers());

it("renders supplier scores in the shape the score endpoint returns", async () => {
  installFakeApi()
    .get("/api/factory/my-access", factoryAccess)
    .get("/api/factory/suppliers/score", [
      {
        supplierId: 7,
        supplierName: "Coastal Fibre",
        totalKg: 1250.5,
        wasteKg: 50,
        wastePct: 4,
        avgCostPerKg: 1.2,
        outputBales: 9,
        score: 90.5,
      },
    ]);
  mount(<FactorySupplierScoreboard />);

  expect(await screen.findAllByText("Coastal Fibre")).not.toHaveLength(0);
  expect(screen.getByText("4.0%")).toBeInTheDocument();
});

async function choosePeriod(user: ReturnType<typeof userEvent.setup>, presetId: string) {
  fireEvent.pointerDown(screen.getByTestId("period-filter-dropdown"), { button: 0, ctrlKey: false });
  await user.click(await screen.findByTestId(presetId));
}

async function chooseCustomDay(user: ReturnType<typeof userEvent.setup>, day: number) {
  await choosePeriod(user, "period-preset-custom");
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: new RegExp(`July ${day}(st|nd|rd|th)?, 2026`) }));
}

it.each([
  ["KPI", "/api/factory/kpis/daily", "2026-06-15", <FactoryKpis />],
  ["supplier score", "/api/factory/suppliers/score", "2026-04-16", <FactorySupplierScoreboard />],
] as const)(
  "keeps the %s report bounded and preserves its initial date range",
  async (_, endpoint, defaultFrom, component) => {
    const user = userEvent.setup();
    const api = installFakeApi().get("/api/factory/my-access", factoryAccess).get(endpoint, []);
    mount(component);

    await waitFor(() =>
      expect(api.callsTo("GET", endpoint)[0]?.query.toString()).toBe(`from=${defaultFrom}&to=2026-07-15`)
    );
    fireEvent.pointerDown(screen.getByTestId("period-filter-dropdown"), { button: 0, ctrlKey: false });
    expect(screen.queryByTestId("period-preset-all-time")).not.toBeInTheDocument();
    await user.click(await screen.findByTestId("period-preset-today"));
    await waitFor(() =>
      expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe("from=2026-07-15&to=2026-07-15")
    );

    await chooseCustomDay(user, 8);
    expect(screen.queryByTestId("period-open-range-from")).not.toBeInTheDocument();
    expect(screen.queryByTestId("period-open-range-to")).not.toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /July 12(th)?, 2026/ }));
    await waitFor(() =>
      expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe("from=2026-07-08&to=2026-07-12")
    );
  }
);

it.each([
  ["from", "from=2026-07-10&to=", "from=2026-07-09&to="],
  ["to", "from=&to=2026-07-10", "from=&to=2026-07-09"],
])("preserves the open Waste %s bound when using date navigation", async (side, selected, shifted) => {
  const user = userEvent.setup();
  const endpoint = "/api/factory/waste";
  const api = installFakeApi().get(endpoint, []);
  mount(<FactoryWaste />);

  await chooseCustomDay(user, 10);
  await user.click(screen.getByTestId(`period-open-range-${side}`));
  await waitFor(() => expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe(selected));
  fireEvent.keyDown(document.body, { key: "-" });
  await waitFor(() => expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe(shifted));
});

it("keeps the rolling seven-day movement range when returning from All Time", async () => {
  const user = userEvent.setup();
  const endpoint = "/api/factory/sheets-sacks/log";
  const api = installFakeApi().get(endpoint, []);
  mount(<MovementLog items={[]} />);

  await waitFor(() => expect(api.callsTo("GET", endpoint)[0]?.query.toString()).toBe("from=2026-07-09&to=2026-07-15"));
  await choosePeriod(user, "period-preset-all-time");
  await waitFor(() => expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe(""));
  await choosePeriod(user, "period-preset-last-7-days");
  expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("Last 7 Days");
  await user.click(screen.getByRole("combobox", { name: "Direction" }));
  await user.click(screen.getByRole("option", { name: /Stock In/ }));
  await waitFor(() =>
    expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe("from=2026-07-09&to=2026-07-15&action=IN")
  );
});

it("disables dates after the custom calendar limit and keeps its final day selectable", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  mount(
    <PeriodFilter
      value={{ fromDate: "", toDate: "2026-07-10", preset: "custom" }}
      onChange={onChange}
      maxDate={new Date(2026, 6, 15, 1)}
    />
  );

  await choosePeriod(user, "period-preset-custom");
  const calendar = within(await screen.findByRole("dialog"));
  expect(calendar.getByRole("button", { name: /July 16(th)?, 2026/ })).toBeDisabled();
  await user.click(calendar.getByRole("button", { name: /July 15(th)?, 2026/ }));
  await user.click(screen.getByTestId("period-open-range-to"));
  expect(onChange).toHaveBeenCalledWith({ fromDate: "", toDate: "2026-07-15", preset: "custom" });
});

it("uses the loaded count and hasMore for an unknown total while preserving the known-total summary", async () => {
  const user = userEvent.setup();
  const onPageChange = vi.fn();
  const idle = { isPending: false, isError: false, retry: vi.fn() };
  const { rerender } = render(
    <PaginationBar page={2} loadedCount={100} hasMore noun="bales" loadMore={idle} onPageChange={onPageChange} />
  );

  expect(screen.getByRole("navigation")).toHaveTextContent("Showing 1–100 bales");
  await user.click(screen.getByRole("button", { name: "Load more" }));
  expect(onPageChange).toHaveBeenCalledWith(3);

  rerender(
    <PaginationBar
      page={2}
      loadedCount={100}
      hasMore
      loadMore={{ ...idle, isPending: true }}
      onPageChange={onPageChange}
    />
  );
  expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();

  rerender(<PaginationBar page={2} loadedCount={102} hasMore={false} noun="bales" onPageChange={onPageChange} />);
  expect(screen.getByRole("navigation")).toHaveTextContent("Showing 1–102 bales");
  expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();

  rerender(<PaginationBar page={2} pageSize={50} total={52} totalPages={2} noun="bales" onPageChange={onPageChange} />);
  expect(screen.getByRole("navigation")).toHaveTextContent("Showing 1–52 of 52 bales");
});

const masterOptions: MasterBaleOptions = {
  canManage: false,
  products: [{ id: 2, code: "PROD", name: "Cotton" }],
  locations: [{ id: 3, name: "Warehouse A" }],
};

const masterRow: MasterBaleRow = {
  id: 51,
  referenceNumber: "MB-51",
  productId: 2,
  productName: "Cotton",
  productCode: "PROD",
  locationId: 3,
  locationName: "Warehouse A",
  originalWeightKg: "50.000",
  allocatedWeightKg: "0.000",
  remainingWeightKg: "50.000",
  sackCount: 0,
  businessDate: "2026-07-02",
  notes: null,
};

it("resets Master Bale filters and fetches page one whenever the results can shrink", async () => {
  const user = userEvent.setup();
  const endpoint = "/api/factory/master-bales";
  const api = installFakeApi()
    .get(endpoint + "/options", masterOptions)
    .get(endpoint, ({ query }) => {
      const page = Number(query.get("page"));
      const filtered = ["search", "productId", "locationId", "from", "to"].some((key) => query.has(key));
      return {
        page,
        rows: [masterRow],
        hasMore: page === 1 && !filtered,
      };
    });
  mount(<FactoryMasterBales companyId={4} />);

  await user.click(await screen.findByRole("button", { name: "Load more" }));
  await waitFor(() => expect(api.callsTo("GET", endpoint).at(-1)?.query.get("page")).toBe("2"));
  fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "  Cotton  " } });
  await waitFor(() => expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toContain("page=1&search=Cotton"));

  await user.click(screen.getByRole("combobox", { name: "Product" }));
  await user.click(await screen.findByRole("option", { name: "PROD — Cotton" }));
  await chooseCustomDay(user, 10);
  await user.click(screen.getByTestId("period-open-range-to"));
  await waitFor(() =>
    expect(Object.fromEntries(api.callsTo("GET", endpoint).at(-1)?.query ?? [])).toEqual({
      expectedCompanyId: "4",
      page: "1",
      search: "Cotton",
      productId: "2",
      to: "2026-07-10",
    })
  );
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
  expect(screen.getByRole("combobox", { name: "Product" })).toHaveTextContent("All products");
  expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("All Time");
  expect(await screen.findByRole("button", { name: "Load more" })).toBeEnabled();
});

const sales: RefSacSaleRow[] = Array.from({ length: 51 }, (_, index) => ({
  saleId: index + 1,
  saleNumber: `Sale #${index + 1}`,
  date: "2026-07-10",
  locationName: "Warehouse A",
  customerName: "Customer A",
  paymentType: "CASH",
  status: index === 50 ? "VOIDED" : "COMPLETED",
  sackCount: 1,
  kg: "2.000",
  refSacRevenueUsd: "1.00",
  wholeSaleUsd: "1.00",
  wholeLineTotalUsd: "1.00",
  daybookUsd: "1.00",
  voucherRevenueUsd: "1.00",
  receiptNumber: null,
  reconciliation: index === 50 ? "reversed" : index === 0 ? "review" : "matched",
}));

function refSacSalesReport(rows: RefSacSaleRow[], priceVisible: boolean): RefSacStockReport {
  return {
    companyId: 4,
    locationId: null,
    priceVisible,
    stock: [],
    totals: summarizeRefSacStock([], priceVisible),
    sales: rows,
    salesSummary: summarizeRefSacSales(rows, priceVisible),
    salesExcludedByContainer: false,
  };
}

it("returns to the first 50 REF SAC sales after filtering a longer list", async () => {
  const user = userEvent.setup();
  const report = refSacSalesReport(sales, true);
  const { rerender } = render(<RefSacSalesReportTable report={report} />, { wrapper: providersWrapper() });

  expect(screen.getByRole("navigation")).toHaveTextContent("Showing 1–50 of 51 sales");
  await user.click(screen.getByRole("button", { name: "Load more" }));
  expect(screen.getByText("Sale #51")).toBeInTheDocument();
  expect(screen.getByText("Sale #1")).toBeInTheDocument();

  await user.click(screen.getByRole("combobox", { name: "Status" }));
  await user.click(screen.getByRole("option", { name: "Needs review" }));
  expect(screen.getByText("Sale #1")).toBeInTheDocument();
  expect(screen.queryByText("Sale #51")).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();

  await user.click(screen.getByRole("combobox", { name: "Status" }));
  await user.click(screen.getByRole("option", { name: "All sales" }));
  expect(screen.getByRole("navigation")).toHaveTextContent("Showing 1–50 of 51 sales");

  rerender(<RefSacSalesReportTable report={{ ...report, priceVisible: false }} />);
  await user.click(screen.getByRole("combobox", { name: "Status" }));
  expect(screen.queryByRole("option", { name: "Needs review" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("option", { name: "Reversed" }));
  expect(screen.getByText("Sale #51")).toBeInTheDocument();
  expect(screen.queryByText("Sale #1")).not.toBeInTheDocument();
});

it("returns to all REF SAC sales on page one when a refresh hides reconciliation", async () => {
  const user = userEvent.setup();
  const reviewed = sales.map<RefSacSaleRow>((sale) => ({ ...sale, status: "COMPLETED", reconciliation: "review" }));
  const report = refSacSalesReport(reviewed, true);
  const { rerender } = render(<RefSacSalesReportTable report={report} />, { wrapper: providersWrapper() });

  await selectOption(user, "Status", "Needs review");
  await user.click(screen.getByRole("button", { name: "Load more" }));
  expect(screen.getByRole("navigation")).toHaveTextContent("Showing 1–51 of 51 sales");

  const masked = reviewed.map<RefSacSaleRow>((sale) => ({
    ...sale,
    refSacRevenueUsd: null,
    wholeSaleUsd: null,
    wholeLineTotalUsd: null,
    daybookUsd: null,
    voucherRevenueUsd: null,
    receiptNumber: null,
    reconciliation: "hidden",
  }));
  rerender(<RefSacSalesReportTable report={refSacSalesReport(masked, false)} />);

  expect(screen.getByRole("combobox", { name: "Status" })).toHaveTextContent("All sales");
  expect(screen.getByRole("navigation")).toHaveTextContent("Showing 1–50 of 51 sales");
  expect(screen.getByText("Sale #1")).toBeInTheDocument();
  expect(screen.queryByText("Sale #51")).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Reconciliation" })).not.toBeInTheDocument();

  rerender(<RefSacSalesReportTable report={report} />);
  expect(screen.getByRole("combobox", { name: "Status" })).toHaveTextContent("All sales");
});

it("keeps Stock Query sales dates open-ended for both ordinary and REF SAC requests", async () => {
  const user = userEvent.setup();
  const endpoint = "/api/factory/stock-query-report";
  const refSac = endpoint + "/ref-sacs";
  const api = installFakeApi()
    .get(endpoint, { products: [], sales: [], locations: [], customers: [], categories: [], containers: [] })
    .get(refSac, {
      companyId: 4,
      locationId: null,
      priceVisible: false,
      stock: [],
      totals: summarizeRefSacStock([], false),
      sales: [],
      salesSummary: null,
      salesExcludedByContainer: false,
    });
  mount(<FactoryStockQueryWorkspace />);
  await waitFor(() => expect(api.callsTo("GET", endpoint)[0]?.query.toString()).toBe(""));

  await chooseCustomDay(user, 10);
  await user.click(screen.getByTestId("period-open-range-from"));
  await waitFor(() => {
    expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe("from=2026-07-10");
    expect(api.callsTo("GET", refSac).at(-1)?.query.toString()).toBe("expectedCompanyId=4&from=2026-07-10");
  });
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("All Time");
});

it("retains Stock Query bounds but shows their dates when a restored relative preset is no longer current", async () => {
  const user = userEvent.setup();
  const endpoint = "/api/factory/stock-query-report";
  const refSac = endpoint + "/ref-sacs";
  const api = installFakeApi()
    .get(endpoint, { products: [], sales: [], locations: [], customers: [], categories: [], containers: [] })
    .get(refSac, refSacSalesReport([], false));
  const stopTracking = installErpNavigationHistory("stock-query-preset-test");

  try {
    const view = mount(<FactoryStockQueryWorkspace />);
    await choosePeriod(user, "period-preset-this-week");
    expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("This Week");
    await waitFor(() => {
      expect(api.callsTo("GET", endpoint).at(-1)?.query.toString()).toBe("from=2026-07-13&to=2026-07-15");
      expect(api.callsTo("GET", refSac).at(-1)?.query.toString()).toBe(
        "expectedCompanyId=4&from=2026-07-13&to=2026-07-15"
      );
    });

    view.unmount();
    vi.setSystemTime(new Date(2026, 6, 20, 12));
    mount(<FactoryStockQueryWorkspace />);
    expect(screen.getByTestId("period-filter-dropdown")).not.toHaveTextContent("This Week");
    expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("13");
    expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("15");
    await waitFor(() => {
      const queries = api.callsTo("GET", endpoint);
      expect(queries).toHaveLength(3);
      expect(queries[2].query.toString()).toBe("from=2026-07-13&to=2026-07-15");
    });
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("All Time");
  } finally {
    stopTracking();
  }
});

it("keeps a Net Position end date as an as-of snapshot and a start date as a balance change", async () => {
  const user = userEvent.setup();
  const endpoint = "/api/stats/net-profit";
  const section = { total: 0, breakdown: [], accounts: [] };
  const snapshot: NetProfitData = {
    totalIncome: 0,
    totalExpenses: 0,
    netProfit: 0,
    forUs: section,
    onUs: section,
    income: section,
    expenses: section,
    netPosition: 0,
    netPositionLabel: "Net Position",
    forUsTotal: 0,
    onUsTotal: 0,
    incomeTotal: 0,
    expensesTotal: 0,
  };
  const api = installFakeApi().get(endpoint, snapshot);
  mount(<NetProfitDetails />);
  await waitFor(() => expect(api.callsTo("GET", endpoint)[0]?.query.toString()).toBe("stockAdjustments=1&reconcile=1"));
  expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent(/^Current balances$/);

  await chooseCustomDay(user, 10);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("button", { name: /July 16(th)?, 2026/ })).toBeDisabled();
  await user.click(screen.getByTestId("period-open-range-to"));
  expect(await screen.findByText("Balances as of 2026-07-10")).toBeInTheDocument();
  expect(api.callsTo("GET", endpoint).map(({ query }) => query.get("toDate"))).toEqual([null, "2026-07-10"]);

  await chooseCustomDay(user, 10);
  await user.click(screen.getByTestId("period-open-range-from"));
  await waitFor(() =>
    expect(api.callsTo("GET", endpoint).map(({ query }) => query.get("toDate"))).toEqual([
      null,
      "2026-07-10",
      "2026-07-15",
      "2026-07-09",
    ])
  );
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent(/^Current balances$/);
  fireEvent.pointerDown(screen.getByTestId("period-filter-dropdown"), { button: 0, ctrlKey: false });
  expect(await screen.findByRole("menuitem", { name: "Current balances" })).toBeInTheDocument();
});

it("labels the empty-range shortcut as the report default while emitting blank bounds", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  mount(
    <PeriodFilter
      value={{ fromDate: "", toDate: "", preset: "all_time" }}
      allTimeLabel="Default period"
      onChange={onChange}
    />
  );
  expect(screen.getByTestId("period-filter-dropdown")).toHaveTextContent("Default period");

  fireEvent.pointerDown(screen.getByTestId("period-filter-dropdown"), { button: 0, ctrlKey: false });
  await user.click(await screen.findByRole("menuitem", { name: "Default period" }));
  expect(onChange).toHaveBeenCalledWith({ fromDate: "", toDate: "", preset: "all_time" });
});

async function selectOption(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(await screen.findByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}

it("preserves shared invoice charge choices and requires a concrete relationship to grant access", async () => {
  company.selectedCompany.companyType = "properties";
  const user = userEvent.setup();
  const base = "/api/intercompany-container-trading";
  const api = installFakeApi()
    .get(base + "/linked-trades", { trades: [] })
    .get(base + "/shared-charges/81", {
      invoiceId: 81,
      externalInvoiceKey: "INV-81",
      chargeType: "freight",
      faceAmount: "100.00",
      evidenceReference: "Verified proof",
      version: 1,
      allocations: [
        {
          tradeId: 3,
          containerNumber: "CN33",
          amount: "100.00",
          expectedVersion: 2,
          relationshipId: 7,
          sourceCompanyId: 4,
          destinationCompanyId: 8,
        },
      ],
    })
    .post(base + "/shared-charge-grants", { id: 12 });
  mount(<LinkedTradesEditorContent />);

  await selectOption(user, "Charge type", "Handling / other");
  expect(screen.getByRole("combobox", { name: "Charge type" })).toHaveTextContent("Handling / other");
  expect(screen.getByLabelText("Posting date")).toHaveAttribute("type", "date");
  fireEvent.change(screen.getByLabelText("Shared invoice ID"), { target: { value: "81" } });
  await user.click(screen.getByRole("button", { name: "Load verified invoice" }));
  fireEvent.change(await screen.findByLabelText("User ID"), { target: { value: "test-editor" } });

  const grant = screen.getByRole("button", { name: "Grant editor permission" });
  expect(grant).toBeDisabled();
  await selectOption(user, "Involved company relationship", "7");
  expect(grant).toBeEnabled();
  await selectOption(user, "Involved company relationship", "Choose relationship");
  expect(grant).toBeDisabled();

  await selectOption(user, "Involved company relationship", "7");
  await selectOption(user, "Permission scope", "All invoices on this company pair");
  await user.click(grant);
  await waitFor(() =>
    expect(api.callsTo("POST", base + "/shared-charge-grants")[0]?.body).toEqual({
      userId: "test-editor",
      relationshipId: 7,
      scope: "relationship",
    })
  );
});

it("keeps receiving disabled when the verified warehouse is cleared", async () => {
  const user = userEvent.setup();
  const endpoint = "/api/intercompany-container-trading/lifecycle";
  installFakeApi()
    .get(endpoint, {
      trades: [
        {
          tradeId: 12,
          physicalContainerId: 55,
          relationshipId: 7,
          sourceCompanyId: 8,
          destinationCompanyId: 4,
          version: 3,
          state: "active",
          containerNumber: "CN55",
          physicalStatus: "arrived",
          landedCost: "100.00",
          received: null,
          canceled: null,
          hasSharedInvoices: false,
          pendingSharedAllocation: false,
          accountingNetted: true,
        },
      ],
      locations: [],
      inventoryAccounts: [],
    })
    .get(endpoint + "/12/receiving-options", {
      destinationCompanyId: 4,
      locations: [{ id: 13, name: "Warehouse A" }],
      inventoryAccountId: 22,
      inventoryAccountStatus: "ready",
    });
  mount(<IntercompanyLifecycleContent embedded physicalContainerId={55} />);

  const label = "Actual receiving warehouse in ERP #4";
  await screen.findByTestId("intercompany-inventory-account-status");
  expect(screen.getByLabelText("Actual posting date")).toHaveAttribute("type", "date");
  expect(screen.queryByLabelText("Documented accounting reason")).toBeNull();
  fireEvent.change(screen.getByLabelText("Arrival or cancellation supporting evidence"), {
    target: { value: "ARRIVAL-1234" },
  });
  await user.click(screen.getByRole("checkbox", { name: /physical goods arrived/ }));
  await user.click(screen.getByRole("checkbox", { name: /includes all approved charges/ }));

  const receive = screen.getByRole("button", { name: "Receive stock and post GIT reclassification" });
  expect(receive).toBeDisabled();
  await selectOption(user, label, "Warehouse A");
  expect(receive).toBeEnabled();
  await selectOption(user, label, "Choose ERP location");
  expect(receive).toBeDisabled();
});

it("keeps the voucher counterpart option clearable when multiple accounts are available", async () => {
  function VoucherCounterpart() {
    const { details } = useNormalIntercompanyVoucher({
      companyId: 4,
      enabled: true,
      voucherType: "Payment",
      paymentAccountType: "bank",
      paymentAccountId: 21,
      entries: [{ accountId: 18, accountType: "ledger", accountName: "Intercompany", amount: "100.00" }],
    });
    return details;
  }

  const user = userEvent.setup();
  installFakeApi().post("/api/intercompany-container-trading/payments/voucher-preview", {
    matched: true,
    match: { relationshipId: 7, sourceCompanyId: 8, destinationCompanyId: 4, role: "destination-payment" },
    counterpartCashAccounts: [
      { id: 31, companyId: 8, type: "bank", name: "Properties bank" },
      { id: 32, companyId: 8, type: "cash", name: "Properties cash" },
    ],
    purchaseOrders: [],
    creditTotal: [],
  });
  mount(<VoucherCounterpart />);

  const label = "Linked company's actual bank/cash account";
  await selectOption(user, label, "Properties cash (cash)");
  expect(screen.getByRole("combobox", { name: label })).toHaveTextContent("Properties cash (cash)");
  await selectOption(user, label, "Choose actual bank/cash account");
  expect(screen.getByRole("combobox", { name: label })).toHaveTextContent("Choose actual bank/cash account");
});
