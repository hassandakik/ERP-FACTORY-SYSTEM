import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import IntercompanyRequests from "@/pages/intercompany-requests/IntercompanyRequests";
import type { ICRequest } from "@/pages/intercompany-requests/IntercompanyRequestActions";
import FactoryRefSacPanel from "@/pages/factory/bales-hub/FactoryRefSacPanel";
import type { MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import type { RefSacPage } from "@shared/factoryRefSacContracts";
import {
  RefSacSalesReportTable,
  RefSacStockReportTable,
} from "@/pages/factory/stock-query-workspace/RefSacReportTables";
import {
  summarizeRefSacStock,
  type RefSacSaleRow,
  type RefSacStockReport,
  type RefSacStockRow,
} from "@shared/factoryRefSacReports";
import { installFakeApi } from "./fakeApi";
import { renderWithProviders } from "./helpers";

const stock: RefSacStockRow = {
  productId: 1,
  productName: "Cotton",
  articleCode: "COT",
  locationId: 1,
  locationName: "Warehouse",
  masterCount: 1,
  openMasterCount: 1,
  originalKg: "12345678901234567.890",
  remainingKg: "12345678901234567.890",
  availableCount: 0,
  availableKg: "0.000",
  soldCount: 0,
  soldKg: "0.000",
  voidedCount: 0,
  physicalKg: "12345678901234567.890",
  availableSellingUsd: "0.00",
  nonUsdAvailableCount: 0,
};

const sale: RefSacSaleRow = {
  saleId: 1,
  saleNumber: "REF-1",
  date: "2026-07-10",
  locationName: "Warehouse",
  customerName: "Wholesale customer",
  paymentType: "CASH",
  status: "VOIDED",
  sackCount: 1001,
  kg: "1234.005",
  refSacRevenueUsd: "-12345678901234567.89",
  wholeSaleUsd: "0.00",
  wholeLineTotalUsd: "-12345678901234567.89",
  daybookUsd: null,
  voucherRevenueUsd: null,
  receiptNumber: "R-001",
  reconciliation: "reversed",
};

const report: RefSacStockReport = {
  companyId: 1,
  locationId: null,
  priceVisible: true,
  stock: [stock],
  totals: summarizeRefSacStock([stock], true),
  sales: [sale],
  salesSummary: null,
  salesExcludedByContainer: false,
};

it("keeps REF SAC kilogram scales and signed USD amounts exact when grouping large values", () => {
  renderWithProviders(
    <>
      <RefSacStockReportTable report={report} />
      <RefSacSalesReportTable report={report} />
    </>
  );

  // The total bars repeat some of these figures, so only the listed rows count here.
  const listedCells = (cell: { name: string }) =>
    screen.getAllByRole("cell", cell).filter((element) => !element.closest("tfoot"));
  expect(listedCells({ name: "12,345,678,901,234,567.890" })).toHaveLength(2);
  expect(listedCells({ name: "0.000" })).toHaveLength(2);
  expect(screen.getByRole("cell", { name: "1,234.005" })).toBeInTheDocument();
  expect(listedCells({ name: "$-12,345,678,901,234,567.89" })).toHaveLength(2);
  expect(listedCells({ name: "$0.00" })).toHaveLength(2);
  expect(screen.getByRole("cell", { name: "Reversed" })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "Reversed / cleared" })).toBeInTheDocument();
  // A reversed sale stays listed but adds nothing to the sales totals.
  const salesTotals = [...document.querySelectorAll("tfoot")][1];
  expect(salesTotals).toHaveTextContent(/^Total00\.000\$0\.00/);
});

it("filters REF SAC stock and sales before paging, without USD pickers", async () => {
  const user = userEvent.setup();
  const second: RefSacStockRow = {
    ...stock,
    productId: stock.productId + 1,
    productName: "Second sack",
    articleCode: "SEC",
  };
  renderWithProviders(
    <>
      <RefSacStockReportTable report={{ ...report, stock: [stock, second] }} />
      <RefSacSalesReportTable report={report} />
    </>
  );
  expect(screen.queryByTestId("ref-sac-stock-desktop-availableSellingUsd")).not.toBeInTheDocument();

  await user.click(screen.getByTestId("ref-sac-stock-desktop-article"));
  const picker = await screen.findByRole("dialog", { name: "Article code column filter" });
  await user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await user.click(await within(picker).findByRole("checkbox", { name: "SEC" }));
  await user.click(within(picker).getByRole("button", { name: "Apply" }));
  expect(await screen.findByTestId("ref-sac-stock-filtered")).toHaveTextContent("Showing 1 of 2");
  expect(screen.getByText("Second sack")).toBeInTheDocument();
  expect(screen.queryByText(stock.productName)).not.toBeInTheDocument();
});

it("omits REF SAC prices, receipts, and reconciliation when the report hides prices", () => {
  const hiddenReport = { ...report, priceVisible: false };
  renderWithProviders(
    <>
      <RefSacStockReportTable report={hiddenReport} />
      <RefSacSalesReportTable report={hiddenReport} />
    </>
  );

  expect(screen.queryByRole("columnheader", { name: "Selling value (USD)" })).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "REF SAC revenue" })).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Reconciliation" })).not.toBeInTheDocument();
  expect(screen.queryByText("R-001")).not.toBeInTheDocument();
  expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "Reversed" })).toBeInTheDocument();
});

it("keeps exact Intercompany Request amounts on the cards and in approval", async () => {
  const user = userEvent.setup();
  const fractional: ICRequest = {
    id: 1,
    fromCompanyName: "Source",
    destCompanyName: "Destination",
    destCompanyId: 2,
    fromVoucherNumber: "PV-1",
    fromVoucherDate: "2026-07-08",
    amount: "9007199254740993.12",
    description: null,
    status: "pending",
    createdAt: "2026-07-08T10:00:00Z",
    approvedByUsername: null,
    approvedAt: null,
    dismissNote: null,
    linkDestLedgerAccountId: 3,
    linkDestLedgerName: "Intercompany payable",
    chosenAccountName: null,
    destVoucherId: null,
  };
  const whole = { ...fractional, id: 2, fromVoucherNumber: "PV-2", amount: "9007199254740993.00" };
  installFakeApi()
    .get("/api/intercompany-requests", [fractional, whole])
    .get("/api/ledger-accounts", [{ id: 4, name: "Cash", companyId: 2 }]);
  renderWithProviders(<IntercompanyRequests />);

  const fractionalCard = await screen.findByTestId("card-ic-request-1");
  expect(within(fractionalCard).getByText("$9,007,199,254,740,993.12")).toBeInTheDocument();
  expect(within(screen.getByTestId("card-ic-request-2")).getByText("$9,007,199,254,740,993")).toBeInTheDocument();
  await user.click(within(fractionalCard).getByRole("button", { name: "Approve" }));
  const approval = await screen.findByRole("dialog", { name: "Approve Payment Request" });
  expect(within(approval).getByText("$9,007,199,254,740,993.12")).toBeInTheDocument();
});

it("shows historical REF SAC currency codes separately on generated sacks and the master summary", async () => {
  const master: MasterBaleRow = {
    id: 3,
    referenceNumber: "MASTER-3",
    productId: 1,
    productName: "Cotton",
    productCode: "COT",
    locationId: 1,
    locationName: "Warehouse",
    originalWeightKg: "3.000",
    allocatedWeightKg: "3.000",
    remainingWeightKg: "0.000",
    sackCount: 3,
    businessDate: "2026-07-08",
    notes: null,
  };
  const page: RefSacPage = {
    master: { id: master.id, referenceNumber: master.referenceNumber, originalWeightKg: master.originalWeightKg },
    allocatedWeightKg: master.allocatedWeightKg,
    remainingWeightKg: master.remainingWeightKg,
    availableCount: 3,
    soldCount: 0,
    availableValue: [
      { currencyCode: "XAF", sellingValue: "9007199254740993.12" },
      { currencyCode: "XOF", sellingValue: "1.20" },
      { currencyCode: "USD", sellingValue: "0.00" },
    ],
    rows: [
      {
        id: 1,
        referenceNumber: "REF-1",
        weightKg: "1.000",
        sellingPrice: "9007199254740993.12",
        currencyCode: "XAF",
        createdAt: "2026-07-08T10:00:00Z",
        soldSaleId: null,
        voidedAt: null,
      },
      {
        id: 2,
        referenceNumber: "REF-2",
        weightKg: "1.000",
        sellingPrice: "1.20",
        currencyCode: "XOF",
        createdAt: "2026-07-08T10:00:00Z",
        soldSaleId: null,
        voidedAt: null,
      },
      {
        id: 3,
        referenceNumber: "REF-3",
        weightKg: "1.000",
        sellingPrice: "0.00",
        currencyCode: "USD",
        createdAt: "2026-07-08T10:00:00Z",
        soldSaleId: null,
        voidedAt: null,
      },
    ],
    page: 1,
    hasMore: false,
    canManage: false,
  };
  installFakeApi().get("/api/factory/master-bales/3/ref-sacs", page);
  renderWithProviders(<FactoryRefSacPanel companyId={1} master={master} canManage={false} onClose={() => undefined} />);

  const generated = await screen.findByRole("table");
  expect(within(generated).getByRole("cell", { name: "9,007,199,254,740,993.12 XAF" })).toBeInTheDocument();
  expect(within(generated).getByRole("cell", { name: "1.20 XOF" })).toBeInTheDocument();
  expect(within(generated).getByRole("cell", { name: "$0.00" })).toBeInTheDocument();
  expect(screen.getByText("9,007,199,254,740,993.12 XAF / 1.20 XOF / $0.00")).toBeInTheDocument();
});
