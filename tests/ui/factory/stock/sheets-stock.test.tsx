/**
 * Sheets & Sacks → current stock: packaging counts and values, the filtered
 * totals, column choice, CSV export, delete, and the load / empty / read-only states.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { ITEMS, SHEETS_URL, kpi, openSheets, stockRow } from "./sheetsFixtures";

const downloadBlob = vi.hoisted(() => vi.fn<(blob: Blob, name: string) => void>());
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));

afterEach(() => downloadBlob.mockReset());

function footer(): string[] {
  const foot = defined(
    screen.getByTestId("factory-sheets-sacks-table").querySelector("tfoot tr"),
    "...cks-table').querySelector('tfoot tr')"
  );
  return Array.from(foot.querySelectorAll("td")).map((cell) => cell.textContent ?? "");
}

describe("Sheets and sacks stock", () => {
  it("shows the counts, piece totals and values of the packaging stock", async () => {
    openSheets();
    expect(await stockRow("Purple Sheet 50kg")).toEqual([
      "",
      "",
      "Purple Sheet 50kg",
      "Sheet",
      "50kg",
      "12",
      "100",
      "1,200",
      "$0.25",
      "$300.00",
      "Top shelf",
      "",
    ]);
    expect(await stockRow("Grey Sack")).toEqual([
      "",
      "",
      "Grey Sack",
      "Sack",
      "—",
      "—",
      "—",
      "300",
      "$1.50",
      "$450.00",
      "—",
      "",
    ]);
    expect(footer()).toEqual(["", "", "Totals (3 items)", "", "", "12", "", "1,500", "", "$750.00", "", ""]);
    expect(kpi("Total Sheets")).toBe("1$300.00 value");
    expect(kpi("Total Sacks")).toBe("1$450.00 value");
    expect(kpi("All Items")).toBe("3Active inventory entries");
    expect(kpi("Total Value")).toBe("$750.00Current inventory value");
  });

  it("narrows the stock by search and type and totals only what is shown", async () => {
    const page = openSheets();
    await stockRow("Grey Sack");
    await page.user.type(screen.getByRole("searchbox", { name: "Search stock" }), "shelf");
    expect(screen.getByText("Showing 1 of 3")).toBeInTheDocument();
    expect(footer()[2]).toBe("Totals (1 items)");
    await page.user.clear(screen.getByRole("searchbox", { name: "Search stock" }));
    await choose(page, "Filter item type", "Sack");
    expect(footer()).toEqual(["", "", "Totals (1 items)", "", "", "—", "", "300", "", "$450.00", "", ""]);
    await page.user.type(screen.getByRole("searchbox", { name: "Search stock" }), "nothing");
    expect(await screen.findByText("No items match your search.")).toBeInTheDocument();
  });

  it("exports the selected rows with only the visible columns", async () => {
    const page = openSheets();
    await stockRow("Grey Sack");
    await page.user.click(screen.getByRole("button", { name: "Choose visible stock columns" }));
    await page.user.click(await screen.findByRole("checkbox", { name: "Notes" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Size / Weight" }));
    expect(screen.queryByRole("columnheader", { name: "Notes" })).not.toBeInTheDocument();
    await page.user.keyboard("{Escape}");

    await page.user.click(screen.getByRole("checkbox", { name: "Select Grey Sack" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Strapping Tape" }));
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Select Strapping Tape" }));
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Select Strapping Tape" }));
    await page.user.click(screen.getByRole("button", { name: /CSV/ }));

    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(name).toMatch(/sheets.sacks.stock.*\.csv$/);
    // A UTF-8 byte order mark first, so Excel reads the names correctly.
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()).slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect((await blob.text()).split("\r\n")).toEqual([
      '"Name","Type","Qty (packs)","# / Pack","Total Pcs","Price / Pc","Total Value"',
      '"Grey Sack","Sack","","","300","1.5","450"',
      '"Strapping Tape","Other","","","0","2","0"',
    ]);

    await page.user.click(screen.getByRole("checkbox", { name: "Select all visible stock rows" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select all visible stock rows" }));
    expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Choose visible stock columns" }));
    await page.user.click(await screen.findByRole("button", { name: "Show all columns" }));
    expect(screen.getByRole("columnheader", { name: "Notes" })).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
  });

  it("deletes an item after confirmation", async () => {
    const page = openSheets({ api: (api) => api.delete(SHEETS_URL + "/:id", respond(204)) });
    await stockRow("Grey Sack");
    await page.user.click(screen.getByRole("button", { name: "Delete Grey Sack" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText(/Delete/, { selector: "p" })).toHaveTextContent("Delete Grey Sack? This cannot be undone.");
    await page.user.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: SHEETS_URL + "/2", body: undefined }])
    );
    expect(await screen.findByText("Item deleted")).toBeInTheDocument();
  });

  it("reports a refused delete", async () => {
    const page = openSheets({
      api: (api) => api.delete(SHEETS_URL + "/:id", respond(409, { message: "Has movements" })),
    });
    await stockRow("Grey Sack");
    await page.user.click(screen.getByRole("button", { name: "Delete Grey Sack" }));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Has movements")).toBeInTheDocument();
  });

  it("lets a View Only user read the stock without any change controls", async () => {
    openSheets({ role: "View Only" });
    await stockRow("Grey Sack");
    expect(screen.queryByTestId("button-add-item")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Grey Sack" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Actions" })).not.toBeInTheDocument();
  });

  it("offers to add the first item on an empty stock", async () => {
    const page = openSheets({ api: (api) => api.get(SHEETS_URL, []) });
    expect(await screen.findByText("No items yet. Add your first sheet or sack.")).toBeInTheDocument();
    await page.user.click(
      defined(screen.getAllByRole("button", { name: "Add Item" }).at(-1), "...button', { name: 'Add Item' }).at(-1)")
    );
    expect(await screen.findByRole("dialog", { name: "Add Item" })).toBeInTheDocument();
  });

  it("shows a load failure and retries", async () => {
    let fail = true;
    const page = openSheets({
      api: (api) => api.get(SHEETS_URL, () => (fail ? respond(500, { message: "Stock offline" }) : ITEMS)),
    });
    expect(await screen.findByText("Could not load sheets and sacks")).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await stockRow("Grey Sack")).toContain("$450.00");
  });

  it("hides the stock tab the user may not see", async () => {
    openSheets({
      factoryAccess: {
        fullAccess: true,
        pageKeys: [],
        hasErpAccess: true,
        hasFactoryAccess: true,
        hiddenCostFields: ["hide_tab_sheets_stock"],
        hideAllCosts: false,
        companyId: 1,
        companyName: "Test Co",
      },
    });
    expect(await screen.findByRole("tab", { name: "Movement Log" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Current Stock" })).not.toBeInTheDocument();
    expect(await screen.findByText("No movement records for this period.")).toBeInTheDocument();
  });
});
