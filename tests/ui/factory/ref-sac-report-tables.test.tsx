/**
 * The REF SAC stock and sales tables filter their loaded rows with header
 * rules. Blank names, unreadable numbers and undated sales are still listed,
 * a rule that hides every row says so instead of the "no stock / no sales"
 * message, and a sale in any other status shows that status as its badge.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  RefSacSalesReportTable,
  RefSacStockReportTable,
} from "@/pages/factory/stock-query-workspace/RefSacReportTables";
import {
  summarizeRefSacSales,
  summarizeRefSacStock,
  type RefSacSaleRow,
  type RefSacStockReport,
  type RefSacStockRow,
} from "@shared/factoryRefSacReports";
import { providersWrapper } from "../helpers";

const stockRow = (productId: number, productName: string, physicalKg: string): RefSacStockRow => ({
  productId,
  productName,
  articleCode: `ART-${productId}`,
  locationId: 1,
  locationName: "  ",
  masterCount: 1,
  openMasterCount: 1,
  originalKg: "10.000",
  remainingKg: "10.000",
  availableCount: 2,
  availableKg: "4.000",
  soldCount: 0,
  soldKg: "0.000",
  voidedCount: 0,
  physicalKg,
  availableSellingUsd: "3.00",
  nonUsdAvailableCount: 0,
});

const saleRow = (saleId: number, status: string, date: string): RefSacSaleRow => ({
  saleId,
  saleNumber: `Sale #${saleId}`,
  date,
  locationName: "Warehouse A",
  customerName: "",
  paymentType: "CASH",
  status,
  sackCount: 1,
  kg: "2.000",
  refSacRevenueUsd: "1.00",
  wholeSaleUsd: "1.00",
  wholeLineTotalUsd: "1.00",
  daybookUsd: "1.00",
  voucherRevenueUsd: "1.00",
  receiptNumber: "RCPT-9",
  reconciliation: "matched",
});

function report(stock: RefSacStockRow[], sales: RefSacSaleRow[], priceVisible = true): RefSacStockReport {
  return {
    companyId: 4,
    locationId: null,
    priceVisible,
    stock,
    totals: summarizeRefSacStock([], priceVisible),
    sales,
    salesSummary: summarizeRefSacSales(sales, priceVisible),
    salesExcludedByContainer: false,
  };
}

async function hideEveryValue(user: ReturnType<typeof userEvent.setup>, testId: string, label: string) {
  await user.click(await screen.findByTestId(testId));
  const dialog = await screen.findByRole("dialog", { name: `${label} column filter` });
  await user.click(within(dialog).getByRole("button", { name: "Deselect all" }));
  await user.click(within(dialog).getByRole("button", { name: "Apply", exact: true }));
}

describe("REF SAC report tables", () => {
  it("lists stock with a blank location or unreadable kg, then says when a rule hides every row", async () => {
    const user = userEvent.setup();
    render(
      <RefSacStockReportTable
        report={report([stockRow(1, "Cotton sacks", "12.000"), stockRow(2, "Wool sacks", "n/a")], [])}
      />,
      { wrapper: providersWrapper() }
    );
    expect(screen.getByText("Cotton sacks")).toBeInTheDocument();
    expect(screen.getByText("Wool sacks")).toBeInTheDocument();

    await hideEveryValue(user, "ref-sac-stock-desktop-product", "Product");
    await waitFor(() => expect(screen.getByText("No rows match the column filters")).toBeInTheDocument());
    expect(screen.queryByText("No independent stock matches these filters.")).not.toBeInTheDocument();
    expect(screen.queryByText("Cotton sacks")).not.toBeInTheDocument();
  });

  it("shows other sale statuses as they are, lists undated sales, and says when a rule hides every sale", async () => {
    const user = userEvent.setup();
    render(
      <RefSacSalesReportTable
        report={report([], [saleRow(1, "PENDING", "not a date"), saleRow(2, "COMPLETED", "2026-07-10T08:00:00Z")])}
      />,
      { wrapper: providersWrapper() }
    );
    expect(screen.getByText("PENDING")).toBeInTheDocument();
    expect(screen.getByText("Sale #1")).toBeInTheDocument();
    expect(screen.getAllByText("RCPT-9")).toHaveLength(2);

    await hideEveryValue(user, "ref-sac-sales-desktop-sale", "Sale");
    await waitFor(() => expect(screen.getByText("No rows match the column filters")).toBeInTheDocument());
    expect(screen.queryByText("No REF SAC POS sales match these filters.")).not.toBeInTheDocument();
  });
});
