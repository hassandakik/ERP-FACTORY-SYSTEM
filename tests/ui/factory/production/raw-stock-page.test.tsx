/**
 * Raw Production: stock KPIs, the category-grouped stock table with its
 * zero-balance toggle and supplier history, the Excel export of the visible
 * rows, load states and what read-only roles may do.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { readFromBuffer } from "@/lib/excelHelper";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { respond } from "../../pageHarness";
import { ATLAS, EMPTY_SOURCE, openRawStock } from "./rawStockFixtures";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const stockTable = () =>
  defined(
    screen.getByRole("columnheader", { name: "Source / Supplier" }).closest("table"),
    "...ource / Supplier' }).closest('table')"
  );
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

describe("Raw Production stock", () => {
  it("sums received, used, free and stock value across every source", async () => {
    openRawStock();
    await screen.findByTestId("row-raw-stock-3");
    expect(screen.getByTestId("text-total-received")).toHaveTextContent("16,300 kg");
    // 12,000 × 0.85 + 3,000 × 1.1 + 500 × 0.2 + 800 × 0.5
    expect(screen.getByTestId("text-total-received-value")).toHaveTextContent("$14,000");
    // Original batches only: the carried-forward remainder is not counted twice.
    expect(screen.getByTestId("text-total-used")).toHaveTextContent("3,000 kg");
    expect(screen.getByTestId("text-total-used-value")).toHaveTextContent("$3,000");
    expect(screen.getByTestId("text-total-free")).toHaveTextContent("9,749.5 kg");
    expect(screen.getByTestId("text-total-value")).toHaveTextContent("Stock Value: $8,624.9");
  });

  it("groups sources by category with category totals and expands a category", async () => {
    const page = openRawStock();
    await screen.findByTestId("row-raw-stock-3");
    const table = stockTable();
    const cyprus = defined(within(table).getByText("Cyprus").closest("tr"), "...le).getByText('Cyprus').closest('tr')");
    expect(cells(cyprus)).toEqual(["Cyprus2 sources", "15,000", "5,500", "9,500", "$8,575", ""]);
    expect(
      cells(defined(within(table).getByText("Uncategorized").closest("tr"), "...ByText('Uncategorized').closest('tr')"))
    ).toEqual(["Uncategorized1 source", "500", "250.5", "249.5", "$49.9", ""]);
    expect(screen.queryByTestId("row-raw-stock-1")).toBeNull();

    await page.user.click(within(cyprus).getByText("Cyprus"));
    expect(cells(screen.getByTestId("row-raw-stock-1")).slice(1, 5)).toEqual([
      "12,000",
      "4,500",
      "7,500",
      "$6,375$0.850000/kg",
    ]);
    expect(within(screen.getByTestId("row-raw-stock-2")).getByText("OB")).toBeInTheDocument();
    expect(screen.queryByTestId("row-raw-stock-4")).toBeNull();
  });

  it("reveals sources with a zero free balance on request", async () => {
    const page = openRawStock();
    await screen.findByTestId("row-raw-stock-3");
    await page.user.click(within(stockTable()).getByText("Cyprus"));
    const toggle = screen.getByTestId("button-toggle-zero-balance");
    expect(toggle).toHaveTextContent("Show 0 Balance (1)");
    await page.user.click(toggle);
    expect(toggle).toHaveTextContent("Hide 0 Balance");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Showing all sources, including empty balances.")).toBeInTheDocument();
    expect(cells(screen.getByTestId("row-raw-stock-4")).slice(1, 4)).toEqual(["800", "800", "0"]);
    expect(within(stockTable()).getByText("3 sources")).toBeInTheDocument();
  });

  it("collapses and expands categories in the phone list", async () => {
    const page = openRawStock();
    await screen.findByTestId("card-raw-stock-mobile-3");
    const list = screen.getByTestId("raw-stock-mobile-list");
    await page.user.click(within(list).getByTestId("button-mobile-raw-stock-category-Uncategorized"));
    expect(within(list).queryByTestId("card-raw-stock-mobile-3")).toBeNull();
    const cyprus = within(list).getByTestId("button-mobile-raw-stock-category-Cyprus");
    expect(cyprus).toHaveTextContent("Cyprus29,500 kg$8,575");
    await page.user.click(cyprus);
    const atlas = within(list).getByTestId("card-raw-stock-mobile-1");
    expect(atlas).toHaveTextContent("Available7,500 kg");
    expect(atlas).toHaveTextContent("Received12,000 kgUsed4,500 kgValue$6,375Cost / kg$0.850000");
  });

  it("says when every source is empty, and when there is no stock at all", async () => {
    openRawStock({ rawStock: [EMPTY_SOURCE] });
    expect(await screen.findAllByText("All sources currently have a zero free balance.")).toHaveLength(2);
  });

  it("shows empty stock and an empty batch list", async () => {
    openRawStock({ rawStock: [], mixBatches: [] });
    expect(await screen.findAllByText("No raw stock available")).toHaveLength(2);
    expect(await screen.findByText("No mix batches")).toBeInTheDocument();
    expect(screen.getByTestId("text-total-received")).toHaveTextContent("0 kg");
    expect(screen.getByTestId("button-export-mix-batch-cost-excel")).toBeDisabled();
  });

  it("treats a failed stock load as no stock", async () => {
    openRawStock({ rawStock: respond(500, { message: "stock down" }) });
    expect(await screen.findAllByText("No raw stock available")).toHaveLength(2);
    expect(screen.getByTestId("text-total-free")).toHaveTextContent("0 kg");
  });

  it("exports the visible stock rows to Excel", async () => {
    const page = openRawStock({
      api: (api) =>
        api.get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Test Co",
        }),
    });
    await screen.findByTestId("row-raw-stock-3");
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = downloads.downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toMatch(/^raw-stock_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const sheet = (await readFromBuffer(await blob.arrayBuffer())).worksheets[0];
    const values: unknown[][] = [];
    sheet.eachRow((row) => values.push((row.values as unknown[]).slice(1)));
    const header = values.findIndex((row) => row[0] === "Category");
    expect(values[header]).toEqual([
      "Category",
      "Source / Supplier",
      "Total Received (kg)",
      "Total Used (kg)",
      "Available (Free) (kg)",
      "Value (USD)",
    ]);
    expect(values.slice(header + 1, header + 4)).toEqual([
      ["Cyprus", "Atlas Rags", 12000, 4500, 7500, 6375],
      ["Cyprus", "Baltic Textiles", 3000, 1000, 2000, 2200],
      ["Uncategorized", "Local Sweep", 500, 250.5, 249.5, 49.9],
    ]);
  });

  it("opens a supplier's raw material history with in and out totals", async () => {
    const page = openRawStock({
      api: (api) =>
        api.get("/api/factory/raw-stock/history/3", [
          {
            kind: "receipt",
            date: "2026-11-20",
            createdAt: "",
            type: "RECEIPT",
            kg: 500,
            costPerKg: 0.2,
            currencyCode: "USD",
            label: "Container MSKU9",
            ref: "MSKU9",
            rawStockId: 5,
          },
          {
            kind: "adjustment",
            date: "2026-11-21",
            createdAt: "",
            type: "ADD",
            kg: 40,
            costPerKg: 0.2,
            currencyCode: "USD",
            label: "Manual",
            ref: "ADJ-1",
            adjId: 1,
            notes: "Found bags",
          },
          {
            kind: "adjustment",
            date: "2026-11-22",
            createdAt: "",
            type: "REMOVE",
            kg: 15.5,
            costPerKg: 0.2,
            currencyCode: "USD",
            label: "Manual",
            ref: "ADJ-2",
            adjId: 2,
          },
          {
            kind: "adjustment",
            date: "2026-11-23",
            createdAt: "",
            type: "DEDUCT",
            kg: 24.5,
            costPerKg: 0.2,
            currencyCode: "USD",
            label: "Waste",
            ref: "ADJ-3",
            adjId: 3,
          },
          {
            kind: "batch",
            date: "",
            createdAt: "",
            type: "USED",
            kg: 235,
            costPerKg: 0.2,
            currencyCode: "USD",
            label: "Mix",
            ref: "MB-2026-021",
            batchId: 21,
            batchStatus: "ACTIVE",
          },
        ]),
    });
    await page.user.click(await screen.findByTestId("link-supplier-name-3"));
    const dialog = await screen.findByRole("dialog", { name: "Raw Material History — Local Sweep" });
    expect(await within(dialog).findByText("MSKU9")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("5 total entries");
    expect(dialog).toHaveTextContent("In (received/added): 540 kg");
    // A DEDUCT already reduced the receipt, so only REMOVE and batch usage count as out.
    expect(dialog).toHaveTextContent("Out (used/deducted): 250.5 kg");
    expect(cells(within(dialog).getByTestId("row-raw-stock-history-adjustment-3"))).toEqual([
      "ADJ-3Waste",
      "23 Nov 2026",
      "-24.5",
      "$0.200000",
      "Deduct from Received",
    ]);
    expect(cells(within(dialog).getByTestId("row-raw-stock-history-batch-21"))[1]).toBe("—");
    expect(within(dialog).getByText("Offload / Receipt")).toBeInTheDocument();
    expect(within(dialog).getByText("Addition")).toBeInTheDocument();
    expect(within(dialog).getByText("Deduction")).toBeInTheDocument();
  });

  it("offers a retry when a supplier's history fails to load", async () => {
    let fail = true;
    const page = openRawStock({
      api: (api) => api.get("/api/factory/raw-stock/history/3", () => (fail ? respond(500, { message: "down" }) : [])),
    });
    await page.user.click(await screen.findByTestId("link-mobile-supplier-name-3"));
    const dialog = await screen.findByRole("dialog");
    fail = false;
    await page.user.click(await within(dialog).findByRole("button", { name: "Try again" }, { timeout: 8000 }));
    expect(await within(dialog).findByText("No raw material history found for this supplier.")).toBeInTheDocument();
  });

  it("hides stock-changing actions from View Only users", async () => {
    const page = openRawStock({ role: "View Only" });
    await screen.findByTestId("row-raw-stock-3");
    expect(screen.queryByTestId("button-offload-container")).toBeNull();
    expect(screen.queryByTestId("button-manage-categories")).toBeNull();
    expect(screen.queryByTestId("button-adjust-3")).toBeNull();
    expect(screen.queryByTestId("button-adjust-mobile-3")).toBeNull();
    expect(screen.getByTestId("button-delete-mix-batch-21")).toBeDisabled();
    expect(screen.getByTestId("button-edit-mix-batch-mobile-21")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-fixed-production-planner"));
    expect(page.writes()).toEqual([]);
  });

  it("lets Create Only users see stock but not add mix batches", async () => {
    openRawStock({ role: "Create Only" });
    await screen.findByTestId("row-raw-stock-3");
    expect(screen.queryByTestId("button-create-mix-batch")).toBeNull();
    expect(screen.queryByTestId("button-batch-3")).toBeNull();
    expect(ATLAS.supplierName).toBe("Atlas Rags");
  });
});
