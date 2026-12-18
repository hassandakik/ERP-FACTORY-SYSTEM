/**
 * Building transfer lines: the source and item sidebars, keyboard entry, row
 * removal and the Excel export of what is on screen.
 */
import { defined } from "@shared/defined";
import { act, screen, waitFor, within } from "@testing-library/react";
import type ExcelJS from "exceljs";
import { utils, writeFile } from "@/lib/excelHelper";
import {
  BRANCH,
  MAIN,
  OIL,
  RICE,
  SUGAR,
  WAREHOUSE,
  chooseDestination,
  chooseSource,
  fillRow,
  openTransferForm,
  sidebar,
} from "./stockTransferPage";

vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile: vi.fn(async () => undefined),
}));

function exportedRows(sheet: string): Record<string, unknown>[] {
  const [workbook, fileName] = defined(
    vi.mocked(writeFile).mock.calls.at(-1),
    "vi.mocked(writeFile).mock.calls.at(-1)"
  ) as [ExcelJS.Workbook, string];
  expect(fileName).toMatch(/\.xlsx$/);
  return utils.sheet_to_json(defined(workbook.getWorksheet(sheet), "workbook.getWorksheet(sheet)"));
}

describe("Stock transfer lines", () => {
  beforeEach(() => vi.mocked(writeFile).mockClear());

  it("lists the source's stock by name with Out for empty items, and filters by code", async () => {
    const page = openTransferForm();
    await chooseSource(page, 0, WAREHOUSE.name);
    await page.user.click(screen.getByTestId("input-item-name-0"));
    const panel = await sidebar("Search Items");
    expect(within(panel).getByText(WAREHOUSE.name)).toBeInTheDocument();
    const names = (await within(panel).findAllByRole("button", { name: /kg|5L/ })).map((b) => b.textContent);
    expect(names).toEqual([`${OIL.name}6`, `${RICE.name}40`, `${SUGAR.name}Out`]);

    await page.user.type(within(panel).getByRole("searchbox"), "sug");
    await waitFor(() => expect(within(panel).getAllByRole("button", { name: /kg|5L/ })).toHaveLength(1));
    expect(within(panel).getByRole("button", { name: /Sugar 1kg/ })).toBeInTheDocument();
    await page.user.clear(within(panel).getByRole("searchbox"));
    await page.user.type(within(panel).getByRole("searchbox"), "zzz");
    expect(await within(panel).findByText("No items found")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("keeps the item sidebar open while the user types in its search box", async () => {
    // The row's blur closes the sidebar after a short delay; that delay is what this checks.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const page = openTransferForm();
      await chooseSource(page, 0, WAREHOUSE.name);
      await page.user.click(screen.getByTestId("input-item-name-0"));
      const panel = await sidebar("Search Items");
      await page.user.type(within(panel).getByRole("searchbox"), "oil");
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(screen.getByRole("heading", { name: "Search Items" })).toBeInTheDocument();
      await page.user.click(within(panel).getByRole("button", { name: /^Oil 5L/ }));
      await waitFor(() => expect(screen.getByTestId("input-item-name-0")).toHaveValue(OIL.name));
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks for a source before listing items", async () => {
    const page = openTransferForm();
    await page.user.click(await screen.findByTestId("input-item-name-0"));
    const panel = await sidebar("Search Items");
    expect(within(panel).getByText("Select a source location to see available items")).toBeInTheDocument();
  });

  it("filters the source list and says when no location matches", async () => {
    const page = openTransferForm();
    await page.user.click(await screen.findByTestId("input-source-0"));
    const panel = await sidebar("Select Source");
    expect(
      within(panel)
        .getAllByRole("button", { name: /Shop|Store|Warehouse/ })
        .map((b) => b.textContent)
    ).toEqual([BRANCH.name, MAIN.name, WAREHOUSE.name]);
    await page.user.type(within(panel).getByRole("searchbox"), "nowhere");
    expect(await within(panel).findByText("No locations found")).toBeInTheDocument();
    await page.user.clear(within(panel).getByRole("searchbox"));
    await page.user.type(within(panel).getByRole("searchbox"), "bra");
    await page.user.click(await within(panel).findByRole("button", { name: BRANCH.name }));
    expect(screen.getByTestId("input-source-0")).toHaveValue(BRANCH.name);
  });

  it("closing a sidebar does not submit the transfer", async () => {
    const page = openTransferForm();
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "4");
    await page.user.click(screen.getByTestId("input-source-0"));
    await page.user.click(screen.getByTestId("button-close-source-sidebar"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Select Source" })).toBeNull());
    await page.user.click(screen.getByTestId("input-item-name-0"));
    await page.user.click(screen.getByTestId("button-close-item-sidebar"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Search Items" })).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("enters a line from the keyboard and Enter on the quantity opens the next line", async () => {
    const page = openTransferForm();
    const source = await screen.findByTestId("input-source-0");
    await page.user.click(source);
    await page.user.type(source, "ware");
    await page.user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByTestId("input-item-name-0")).toHaveFocus());
    expect(source).toHaveValue(WAREHOUSE.name);

    await within(await sidebar("Search Items")).findByRole("button", { name: /Oil 5L/ });
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    await waitFor(() => expect(screen.getByTestId("input-item-name-0")).toHaveValue(RICE.name));
    await waitFor(() => expect(screen.getByTestId("input-transfer-quantity-0")).toHaveFocus());

    await page.user.keyboard("3{Enter}");
    await waitFor(() => expect(screen.getByTestId("input-source-1")).toHaveFocus());
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 37.5");
  });

  it("removes a line and its amount from the total", async () => {
    const page = openTransferForm();
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "2");
    await page.user.click(screen.getByTestId("button-add-transfer-row-mobile"));
    await fillRow(page, 1, WAREHOUSE.name, OIL.name, "5");
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 65");
    await page.user.click(screen.getByTestId("button-remove-transfer-0"));
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 40");
    expect(screen.getByTestId("input-item-name-0")).toHaveValue(OIL.name);
    expect(screen.queryByTestId("input-item-name-1")).toBeNull();
  });

  it("exports a summary and a detailed sheet of the lines on screen", async () => {
    const page = openTransferForm();
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "4");
    await page.user.type(screen.getByTestId("input-transfer-notes"), "Restock");

    await page.user.click(screen.getByTestId("button-export-stock-transfer"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Summary Export" }));
    await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
    expect(exportedRows("Stock Transfer Summary")).toEqual([
      {
        "Voucher Type": "Stock Transfer",
        Date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        "Destination Location": BRANCH.name,
        "Total Items": 1,
        "Total Quantity": "4.00",
        "Total Amount": "50.00",
        Notes: "Restock",
        Optional: "No",
      },
    ]);

    await page.user.click(screen.getByTestId("button-export-stock-transfer"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Detailed Export" }));
    await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(2));
    expect(exportedRows("Stock Transfer Detailed")).toEqual([
      {
        Date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        "Source Location": WAREHOUSE.name,
        "Destination Location": BRANCH.name,
        "Item Code": RICE.code,
        "Item Name": RICE.name,
        Quantity: "4.00",
        Rate: "12.50",
        Amount: "50.00",
        Notes: "Restock",
        Optional: "No",
      },
    ]);
    expect(page.writes()).toEqual([]);
  });
});
