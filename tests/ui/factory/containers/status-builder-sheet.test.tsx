/**
 * Factory Sheets (status builder): the grid with DIFF / TOTAL / DIFFERENCE
 * values as rendered, cell, label and header edits with the exact PUT,
 * rows and columns, keyboard movement, hidden columns, load states and the
 * read-only view.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import type { ApiSheet } from "@/pages/factory/factorystatusbuilder/types";
import { openStatusBuilder, SHEETS, STOCK, STOCK_BODY } from "./statusBuilderFixtures";

/** Plain manual columns only, for keyboard movement. */
const GRID: ApiSheet = {
  ...STOCK,
  id: 3,
  name: "Grid",
  columns: [
    { id: "g_a", label: "A" },
    { id: "g_b", label: "B" },
  ],
  rows: [
    { id: "g_n", label: "North", cells: [1, 2] },
    { id: "g_s", label: "South", cells: [3, 4] },
  ],
};

function cellText(testId: string): string {
  const el = screen.getByTestId(testId);
  return el instanceof HTMLInputElement ? el.value : (el.textContent ?? "");
}

describe("Factory Sheets grid", () => {
  it("shows the page's values with computed DIFF, TOTAL and DIFFERENCE", async () => {
    openStatusBuilder();
    await screen.findByTestId("sb-grid-table");
    expect(screen.getByRole("tab", { name: "Stock" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Summary" })).toHaveAttribute("aria-selected", "false");
    expect(cellText("sb-input-row-label-0")).toBe("Bales");
    expect(cellText("sb-input-row-label-1")).toBe("30/11/2026");
    expect(cellText("sb-input-col-header-2")).toBe("DIFF");
    expect(cellText("sb-input-cell-0-0")).toBe("100");
    expect(cellText("sb-input-cell-1-1")).toBe("-");
    expect(cellText("sb-diff-cell-0-2")).toBe("40");
    expect(screen.getByTestId("sb-diff-cell-0-2")).toHaveAttribute("title", "Auto-calculated: DIFF");
    expect(cellText("sb-diff-cell-1-2")).toBe("");
    expect(cellText("sb-total-cell-0-3")).toBe("160");
    expect(cellText("sb-total-cell-1-3")).toBe("20");
    expect(["0", "1", "2", "3"].map((ci) => cellText(`sb-footer-diff-${ci}`))).toEqual(["120", "60", "60", "180"]);
    expect(screen.getByTestId("sb-button-save")).toBeDisabled();
  });

  it("saves edited cells, labels and headers as one PUT", async () => {
    const page = openStatusBuilder({ api: (api) => api.put(`${SHEETS}/:id`, { success: true }) });
    await screen.findByTestId("sb-grid-table");
    // Pasted in one go: typing a decimal point key by key is lost (see the report).
    await page.user.clear(screen.getByTestId("sb-input-cell-0-1"));
    await page.user.paste("1,250.5");
    expect(cellText("sb-diff-cell-0-2")).toBe("-1,150.5");
    expect(cellText("sb-footer-diff-1")).toBe("1,250.5");
    await page.user.clear(screen.getByTestId("sb-input-cell-1-0"));
    await page.user.type(screen.getByTestId("sb-input-cell-1-0"), "late");
    await page.user.clear(screen.getByTestId("sb-input-row-label-0"));
    await page.user.type(screen.getByTestId("sb-input-row-label-0"), "Bales in");
    await page.user.type(screen.getByTestId("sb-input-col-header-1"), " count");

    await page.user.click(screen.getByTestId("sb-button-save"));
    expect(await screen.findByText("All pages saved.")).toBeInTheDocument();
    expect(page.sent("PUT", `${SHEETS}/1`)).toEqual([
      {
        name: "Stock",
        columns: [STOCK_BODY.columns[0], { id: "c_close", label: "Closing count" }, ...STOCK_BODY.columns.slice(2)],
        rows: [
          { id: "r_bales", label: "Bales in", cells: [100, 1250.5, null, null] },
          { id: "r_day", label: "2026-11-30", cells: ["late", "-", null, null] },
        ],
      },
    ]);
    expect(page.sent("PUT", `${SHEETS}/2`)).toEqual([]);
    expect(await screen.findByTestId("sb-text-autosaved")).toHaveTextContent(/^Autosaved /);
    expect(screen.getByTestId("sb-button-save")).toBeDisabled();
  });

  it("reports a failed save and keeps the changes", async () => {
    const page = openStatusBuilder({
      api: (api) => api.put(`${SHEETS}/:id`, respond(409, { message: "Sheet changed elsewhere" })),
    });
    await screen.findByTestId("sb-grid-table");
    await page.user.type(screen.getByTestId("sb-input-cell-1-1"), "0");
    await page.user.click(screen.getByTestId("sb-button-save"));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(page.sent("PUT", `${SHEETS}/1`)).toEqual([
      { ...STOCK_BODY, rows: [STOCK_BODY.rows[0], { ...STOCK_BODY.rows[1], cells: [20, 0, null, null] }] },
    ]);
    expect(screen.getByTestId("sb-button-save")).toBeEnabled();
  });

  it("adds and deletes rows and columns, confirming deletes", async () => {
    const page = openStatusBuilder({ api: (api) => api.put(`${SHEETS}/:id`, { success: true }) });
    await screen.findByTestId("sb-grid-table");
    await page.user.click(screen.getByTestId("sb-button-add-row"));
    await page.user.type(screen.getByTestId("sb-input-row-label-2"), "Sacks");
    await page.user.type(screen.getByTestId("sb-input-cell-2-0"), "7");
    await page.user.click(screen.getByTestId("sb-button-add-column"));
    expect(cellText("sb-input-col-header-4")).toBe("Col 5");

    await page.user.click(screen.getByTestId("sb-button-remove-row-1"));
    const rowDialog = await screen.findByRole("alertdialog", { name: "Delete Row?" });
    expect(rowDialog).toHaveTextContent(
      'Are you sure you want to delete "30/11/2026"? All data in this row will be lost.'
    );
    await page.user.click(within(rowDialog).getByRole("button", { name: "Delete" }));

    await page.user.click(screen.getByTestId("sb-button-remove-col-3"));
    const colDialog = await screen.findByRole("alertdialog", { name: "Delete Column?" });
    await page.user.click(within(colDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("sb-total-cell-0-3")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("sb-button-remove-col-3"));
    await page.user.click(
      within(await screen.findByRole("alertdialog", { name: "Delete Column?" })).getByRole("button", { name: "Delete" })
    );

    await page.user.click(screen.getByTestId("sb-button-save"));
    expect(await screen.findByText("All pages saved.")).toBeInTheDocument();
    expect(page.sent("PUT", `${SHEETS}/1`)).toEqual([
      {
        name: "Stock",
        columns: [...STOCK_BODY.columns.slice(0, 3), { id: expect.stringMatching(/^col_/), label: "Col 5" }],
        rows: [
          { id: "r_bales", label: "Bales", cells: [100, 60, null, null] },
          { id: expect.stringMatching(/^row_/), label: "Sacks", cells: [7, null, null, null] },
        ],
      },
    ]);
  });

  it("moves between cells with the keyboard and grows the sheet from the last row", async () => {
    const page = openStatusBuilder({ sheets: [GRID] });
    await screen.findByTestId("sb-grid-table");
    await page.user.click(screen.getByRole("textbox", { name: "North A" }));
    await page.user.keyboard("{Tab}");
    expect(screen.getByRole("textbox", { name: "North B" })).toHaveFocus();
    await page.user.keyboard("{Tab}");
    expect(screen.getByRole("textbox", { name: "South A" })).toHaveFocus();
    await page.user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(screen.getByRole("textbox", { name: "North B" })).toHaveFocus();
    await page.user.keyboard("{ArrowDown}");
    expect(screen.getByRole("textbox", { name: "South B" })).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByRole("textbox", { name: "North B" })).toHaveFocus();
    await page.user.keyboard("{Home}{ArrowLeft}");
    expect(screen.getByRole("textbox", { name: "North A" })).toHaveFocus();
    await page.user.keyboard("{End}{ArrowRight}");
    expect(screen.getByRole("textbox", { name: "North B" })).toHaveFocus();
    await page.user.keyboard("{Enter}");
    expect(screen.getByRole("textbox", { name: "South B" })).toHaveFocus();
    await page.user.keyboard("{Enter}");
    expect(await screen.findByTestId("sb-input-row-label-2")).toHaveValue("");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Row 3 B" })).toHaveFocus());
    await page.user.keyboard("{Control>}i{/Control}");
    expect(screen.getByRole("textbox", { name: "Column 3" })).toHaveValue("Col 3");
    expect(screen.getByTestId("sb-button-save")).toBeEnabled();
  });

  it("hides columns from view only, skipping them when tabbing, and shows them all again", async () => {
    const page = openStatusBuilder({ sheets: [{ ...GRID, columns: [...GRID.columns, { id: "g_c", label: "C" }] }] });
    await screen.findByTestId("sb-grid-table");
    await page.user.click(screen.getByRole("button", { name: "Choose visible columns" }));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "B" }));
    expect(screen.getByRole("textbox", { name: "North B" }).closest("td")).toHaveClass("hidden");
    await page.user.click(screen.getByRole("textbox", { name: "North A" }));
    await page.user.keyboard("{Tab}");
    expect(screen.getByRole("textbox", { name: "North C" })).toHaveFocus();
    await page.user.click(screen.getByRole("button", { name: "Choose visible columns" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Show all columns" }));
    expect(screen.getByRole("textbox", { name: "North B" }).closest("td")).not.toHaveClass("hidden");
    expect(screen.getByTestId("sb-button-save")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("shows the empty and error states, with a retry", async () => {
    let calls = 0;
    const page = openStatusBuilder({
      api: (api) =>
        api.get(SHEETS, () => {
          calls += 1;
          return calls === 1 ? respond(500, { message: "down" }) : [];
        }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No pages yet. Import an Excel file or add a page.")).toBeInTheDocument();
    expect(screen.getByTestId("sb-button-export-excel")).toBeDisabled();
  });

  it("shows the sheet read-only to View Only users", async () => {
    const page = openStatusBuilder({ role: "View Only", sheets: [STOCK] });
    await screen.findByTestId("sb-grid-table");
    expect(screen.getByTestId("sb-input-cell-0-0")).toHaveAttribute("readonly");
    expect(screen.getByTestId("sb-input-row-label-0")).toHaveAttribute("readonly");
    expect(screen.queryByTestId("sb-button-save")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sb-button-import-excel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sb-button-add-tab")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sb-button-add-row")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sb-button-remove-col-0")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sb-button-cell-menu-0-0")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("sb-input-cell-1-0"));
    await page.user.keyboard("{Enter}{Control>}i{/Control}");
    expect(screen.queryByTestId("sb-input-row-label-2")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sb-input-col-header-4")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
