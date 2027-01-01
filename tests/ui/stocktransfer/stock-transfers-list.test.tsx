/**
 * The Stock Transfers list: loads the period's transfers with their totals,
 * searches them, opens a transfer's voucher, and lets users who may change
 * records edit a transfer's notes.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import StockTransfers from "@/pages/sales-tools-hub/StockTransfers";
import type { StockTransferRow } from "@/pages/sales-tools-hub/useStockTransfersState";
import { exportOperationalWorkbook } from "@/lib/operationalExcelExport";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import type { FakeApi } from "../fakeApi";

vi.mock("@/lib/operationalExcelExport", () => ({ exportOperationalWorkbook: vi.fn(async () => []) }));

const LIST = "/api/stock-transfers/list";

function row(overrides: Partial<StockTransferRow>): StockTransferRow {
  return {
    transferId: 1,
    voucherId: 100,
    voucherNumber: "TRANSFER-100",
    voucherDate: "2026-12-01",
    notes: "Weekly restock",
    inventoryApplied: true,
    sourceLocationName: "Warehouse",
    destinationLocationName: "Branch Shop",
    itemCount: 2,
    quantity: 40,
    totalAmount: 250.5,
    stockItemNames: ["Rice 25kg", "Oil 5L"],
    createdAt: "2026-12-01T09:00:00Z",
    ...overrides,
  };
}

const RESTOCK = row({});
const RETURNED = row({
  transferId: 2,
  voucherId: 101,
  voucherNumber: "TRANSFER-101",
  notes: null,
  inventoryApplied: false,
  sourceLocationName: "Branch Shop",
  destinationLocationName: "Main Store",
  itemCount: 3,
  quantity: 20,
  totalAmount: 99.5,
  stockItemNames: ["Sugar 1kg", "Salt", "Flour"],
});

function openList(
  api: (api: FakeApi) => void = (fake) => fake.get(LIST, [RESTOCK, RETURNED]),
  options: RenderPageOptions = {}
) {
  return renderPage(<StockTransfers />, { route: "/stock-transfers", ...options, api });
}

describe("Stock Transfers list", () => {
  it("shows the period's transfers with count, total value and pending count", async () => {
    const page = openList();
    const first = await screen.findByTestId("row-transfer-1");
    expect(first).toHaveTextContent("TRANSFER-100");
    expect(first).toHaveTextContent("WarehouseBranch Shop");
    expect(first).toHaveTextContent("Rice 25kg, Oil 5L");
    expect(first).toHaveTextContent("$ 250.50");
    expect(first).toHaveTextContent("Applied");
    const second = screen.getByTestId("row-transfer-2");
    expect(second).toHaveTextContent("Sugar 1kg +2 more");
    expect(second).toHaveTextContent("Pending");
    const stat = (label: string) => screen.getByTestId(`card-stat-${label.toLowerCase().replace(" ", "-")}`);
    expect(stat("Transfers")).toHaveTextContent("2");
    expect(stat("Total Value")).toHaveTextContent("$ 350");
    expect(stat("Pending")).toHaveTextContent("1");
    expect(stat("Quantity moved")).toHaveTextContent("60");
    expect(first).toHaveTextContent("Rice 25kg, Oil 5L40$ 250.50");
    expect(screen.getByTestId("text-item-count-mobile-2")).toHaveTextContent("3 items");
    const query = page.api.callsTo("GET", LIST)[0].query;
    expect(query.get("startDate")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(query.get("endDate")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("says when the period has no transfers", async () => {
    openList((api) => api.get(LIST, []));
    expect(await screen.findByText("No transfers found")).toBeInTheDocument();
    expect(screen.getByText("No stock transfers in the selected period")).toBeInTheDocument();
  });

  it("offers a retry when the list cannot load", async () => {
    const page = openList((api) => api.get(LIST, respond(500, { message: "down" })));
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    page.api.get(LIST, [RESTOCK]);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-transfer-1")).toBeInTheDocument();
  });

  it("searches by location or item and can reset the filters", async () => {
    const page = openList();
    await screen.findByTestId("row-transfer-1");
    await page.user.type(screen.getByTestId("input-search"), "sugar");
    await waitFor(() => expect(screen.queryByTestId("row-transfer-1")).toBeNull());
    expect(screen.getByTestId("row-transfer-2")).toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-search"));
    await page.user.type(screen.getByTestId("input-search"), "nothing like this");
    expect(await screen.findByText("Try adjusting your search or date range")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-reset-filters"));
    expect(await screen.findByTestId("row-transfer-1")).toBeInTheDocument();
  });

  it("filters and sorts the complete authorized transfer list on desktop and phone", async () => {
    const page = openList();
    await screen.findByTestId("row-transfer-1");
    const toolbar = screen.getByRole("toolbar", { name: "Stock transfer column controls" });
    await page.user.click(within(toolbar).getByTestId("stock-transfers-voucher"));
    await page.user.click(await screen.findByRole("button", { name: "Z to A" }));
    expect(
      screen.getByTestId("row-transfer-2").compareDocumentPosition(screen.getByTestId("row-transfer-1")) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    await page.user.click(within(toolbar).getByTestId("stock-transfers-status"));
    const picker = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "Pending" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.queryByTestId("row-transfer-1")).toBeNull();
    expect(screen.getByTestId("row-transfer-2")).toBeInTheDocument();
    expect(screen.queryByTestId("card-transfer-1")).toBeNull();
    expect(screen.getByTestId("card-transfer-2")).toBeInTheDocument();
    const stat = (label: string) => screen.getByTestId(`card-stat-${label.toLowerCase().replace(" ", "-")}`);
    expect(stat("Transfers")).toHaveTextContent("2");
    expect(stat("Total Value")).toHaveTextContent("$ 350");

    await page.user.click(screen.getByRole("button", { name: "Clear all column filters" }));
    expect(await screen.findByTestId("row-transfer-1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear all column filters" })).toBeNull();
  });

  it("says when the column filters leave no transfers", async () => {
    const page = openList();
    await screen.findByTestId("row-transfer-1");
    const toolbar = screen.getByRole("toolbar", { name: "Stock transfer column controls" });
    await page.user.click(within(toolbar).getByTestId("stock-transfers-status"));
    const picker = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("Clear or adjust the column filters.")).toBeInTheDocument();
  });

  it("reloads the transfers for another period", async () => {
    const page = openList();
    await screen.findByTestId("row-transfer-1");
    const before = page.api.callsTo("GET", LIST).length;
    fireEvent.pointerDown(screen.getByTestId("period-filter-dropdown"), { button: 0, ctrlKey: false });
    await page.user.click(await screen.findByTestId("period-preset-yesterday"));
    await waitFor(() => expect(page.api.callsTo("GET", LIST).length).toBeGreaterThan(before));
    const query = defined(page.api.callsTo("GET", LIST).at(-1), "page.api.callsTo('GET', LIST).at(-1)").query;
    expect(query.get("startDate")).toBe(query.get("endDate"));
  });

  it("opens the transfer's voucher in the daybook", async () => {
    const page = openList();
    await page.user.click(await screen.findByTestId("button-open-2"));
    expect(page.path()).toBe("/daybook?voucherId=101");
  });

  it("saves edited notes with the exact request", async () => {
    const page = openList((api) => {
      api.get(LIST, [RESTOCK, RETURNED]);
      api.patch("/api/stock-transfers/:id", { ok: true });
    });
    await page.user.click(await screen.findByTestId("button-edit-1"));
    const dialog = await screen.findByRole("dialog", { name: "Transfer Notes — TRANSFER-100" });
    expect(dialog).toHaveTextContent("2 items");
    expect(dialog).toHaveTextContent("$ 250.50");
    const notes = within(dialog).getByLabelText("Notes");
    expect(notes).toHaveValue("Weekly restock");
    await page.user.clear(notes);
    await page.user.type(notes, "Checked on arrival");
    await page.user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/stock-transfers/1")).toEqual([{ notes: "Checked on arrival" }])
    );
    expect(await screen.findByText("Notes updated")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the dialog open and explains a refused notes update", async () => {
    const page = openList((api) => {
      api.get(LIST, [RESTOCK]);
      api.patch("/api/stock-transfers/:id", respond(409, { message: "Transfer is locked" }));
    });
    await page.user.click(await screen.findByTestId("button-edit-1"));
    const dialog = await screen.findByRole("dialog");
    await page.user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Failed to update notes")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("does not offer note editing to View Only users", async () => {
    const page = openList(undefined, { role: "View Only" });
    await screen.findByTestId("row-transfer-1");
    expect(screen.queryByTestId("button-edit-1")).toBeNull();
    expect(screen.queryByTestId("button-edit-mobile-1")).toBeNull();
    expect(screen.getByTestId("button-open-1")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("exports the rows on screen to Excel", async () => {
    const page = openList();
    await screen.findByTestId("row-transfer-1");
    await page.user.click(screen.getByRole("button", { name: "Export" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
    await waitFor(() => expect(exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    const [{ title, sheets }] = vi.mocked(exportOperationalWorkbook).mock.calls[0];
    expect(title).toBe("Stock Transfers");
    expect(sheets[0].columns.map((column) => column.header)).toEqual([
      "Voucher",
      "Date",
      "From",
      "To",
      "Items",
      "Quantity",
      "Total",
      "Status",
      "Notes",
    ]);
    expect(sheets[0].rows.map((r) => Object.values(r))).toEqual([
      [
        "TRANSFER-100",
        expect.any(String),
        "Warehouse",
        "Branch Shop",
        "Rice 25kg, Oil 5L",
        40,
        250.5,
        "Applied",
        "Weekly restock",
      ],
      [
        "TRANSFER-101",
        expect.any(String),
        "Branch Shop",
        "Main Store",
        "Sugar 1kg, Salt, Flour",
        20,
        99.5,
        "Pending",
        null,
      ],
    ]);
  });

  it("opens and edits from the phone cards", async () => {
    const page = openList((api) =>
      api.get(LIST, [RESTOCK, row({ transferId: 3, voucherId: 103, notes: null, stockItemNames: [] })])
    );
    await page.user.click(await screen.findByTestId("card-transfer-3"));
    expect(page.path()).toBe("/daybook?voucherId=103");
    await page.user.click(screen.getAllByTestId("button-edit-mobile-3")[0]);
    expect(await screen.findByRole("dialog", { name: "Transfer Notes — TRANSFER-100" })).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-edit"));
    await page.user.click(screen.getByTestId("button-edit-mobile-1"));
    expect(await screen.findByLabelText("Notes")).toHaveValue("Weekly restock");
    await page.user.click(screen.getByTestId("button-cancel-edit"));
    await page.user.click(screen.getByTestId("button-open-mobile-1"));
    expect(page.path()).toBe("/daybook?voucherId=100");
    expect(page.writes()).toEqual([]);
  });

  it("hides voucher numbers and notes when asked to", async () => {
    renderPage(<StockTransfers hideVoucherNotes />, {
      route: "/stock-transfers",
      api: (api) => api.get(LIST, [RESTOCK]),
    });
    const first = await screen.findByTestId("row-transfer-1");
    expect(first).not.toHaveTextContent("TRANSFER-100");
    expect(first).not.toHaveTextContent("Weekly restock");
    expect(screen.queryByRole("columnheader", { name: "Notes" })).toBeNull();
    expect(screen.queryByTestId("stock-transfers-voucher")).toBeNull();
    expect(screen.queryByTestId("stock-transfers-notes")).toBeNull();
  });
});
