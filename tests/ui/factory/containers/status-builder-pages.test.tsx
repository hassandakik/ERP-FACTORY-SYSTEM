/**
 * Factory Sheets (status builder): pages (add, rename, delete), linked cells
 * across pages, change history, Excel import / export / template and the
 * autosave.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { OPENING_LINK, openStatusBuilder, SHEETS, STOCK, STOCK_BODY, SUMMARY } from "./statusBuilderFixtures";

afterEach(() => {
  vi.useRealTimers();
});

async function openSummary(page: RenderedPage): Promise<void> {
  await page.user.click(await screen.findByRole("tab", { name: "Summary" }));
  await screen.findByTestId("sb-linked-cell-0-0");
}

async function chooseInDialog(page: RenderedPage, testId: string, option: string): Promise<void> {
  await page.user.click(screen.getByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("Factory Sheets pages", () => {
  it("adds a page, renames one and saves the new name", async () => {
    const page = openStatusBuilder({
      api: (api) => {
        api.post(SHEETS, ({ body }) => ({ ...STOCK, id: 7, name: (body as { name: string }).name, rows: [] }));
        api.put(`${SHEETS}/:id`, { success: true });
      },
    });
    await page.user.click(await screen.findByTestId("sb-button-add-tab"));
    expect(await screen.findByRole("tab", { name: "Page 3" })).toHaveAttribute("aria-selected", "true");
    expect(page.sent("POST", SHEETS)).toEqual([{ name: "Page 3" }]);

    await page.user.dblClick(screen.getByRole("tab", { name: "Stock" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    await page.user.clear(name);
    await page.user.type(name, "Stock count{Enter}");
    await page.user.click(screen.getByRole("tab", { name: "Summary" }));
    screen.getByRole("tab", { name: "Summary" }).focus();
    await page.user.keyboard("{F2}");
    await page.user.click(screen.getByRole("textbox", { name: "Name" }));
    await page.user.keyboard("x{Escape}");
    expect(screen.getByRole("tab", { name: "Summary" })).toBeInTheDocument();

    await page.user.click(screen.getByTestId("sb-button-save"));
    expect(await screen.findByText("All pages saved.")).toBeInTheDocument();
    expect(page.sent("PUT", `${SHEETS}/1`)).toEqual([{ ...STOCK_BODY, name: "Stock count" }]);
  });

  it("reports a page that cannot be created", async () => {
    const page = openStatusBuilder({ api: (api) => api.post(SHEETS, respond(403, { message: "Limit reached" })) });
    await page.user.click(await screen.findByTestId("sb-button-add-tab"));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("deletes the active page after confirmation", async () => {
    const page = openStatusBuilder({ api: (api) => api.delete(`${SHEETS}/:id`, { success: true }) });
    await openSummary(page);
    await page.user.click(screen.getByRole("button", { name: "Delete page Summary" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Page?" });
    expect(dialog).toHaveTextContent("This page and all its data will be permanently deleted.");
    await page.user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Page deleted")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", `${SHEETS}/2`)).toHaveLength(1);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Stock"]);
    expect(screen.queryByRole("button", { name: /Delete page/ })).not.toBeInTheDocument();
  });
});

describe("Factory Sheets linked cells", () => {
  it("shows linked values, broken links and follows the change into the saved page", async () => {
    const page = openStatusBuilder({ api: (api) => api.put(`${SHEETS}/:id`, { success: true }) });
    await openSummary(page);
    const linked = screen.getByTestId("sb-linked-cell-0-0");
    expect(linked).toHaveTextContent("100");
    expect(linked).toHaveAttribute("title", "Linked from: Stock → Bales → Opening");
    expect(screen.getByTestId("sb-linked-cell-1-0")).toHaveTextContent(/^$/);
    expect(screen.getByTestId("sb-footer-diff-0")).toHaveTextContent("100");

    await page.user.click(screen.getByTestId("sb-button-cell-menu-1-0"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Copy value as manual" }));
    expect(screen.getByRole("textbox", { name: "Old Value" })).toHaveValue("");

    await page.user.click(screen.getByTestId("sb-button-cell-menu-0-0"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Change link" }));
    const dialog = await screen.findByRole("dialog", { name: "Link Cell" });
    expect(within(dialog).getByText("Stock → Bales → Opening")).toBeInTheDocument();
    await chooseInDialog(page, "sb-select-link-row", "2026-11-30");
    await chooseInDialog(page, "sb-select-link-col", "Opening");
    expect(within(dialog).getByText("Stock → 2026-11-30 → Opening")).toBeInTheDocument();
    expect(within(dialog).getByText("20")).toBeInTheDocument();
    await chooseInDialog(page, "sb-select-link-row", "Difference (auto-calculated)");
    await chooseInDialog(page, "sb-select-link-col", "Closing");
    expect(within(dialog).getByText("Stock → Difference (auto) → Closing")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("sb-button-link-save"));
    expect(screen.getByTestId("sb-linked-cell-0-0")).toHaveTextContent("60");

    await page.user.click(screen.getByTestId("sb-button-save"));
    expect(await screen.findByText("All pages saved.")).toBeInTheDocument();
    // The page may also save itself while the link is being chosen; the last save is the one that counts.
    expect(page.sent("PUT", `${SHEETS}/2`).at(-1)).toEqual({
      name: "Summary",
      columns: SUMMARY.columns,
      rows: [
        {
          id: "s_open",
          label: "Opening bales",
          cells: [{ value: null, link: { ...OPENING_LINK, sourceRowId: "__diff__", sourceColumnId: "c_close" } }],
        },
        { id: "s_broken", label: "Old", cells: [null] },
      ],
    });
  });

  it("links a manual cell, flags the loop it makes, then unlinks it", async () => {
    const page = openStatusBuilder();
    await page.user.click(await screen.findByTestId("sb-button-cell-menu-0-0"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Link cell" }));
    const dialog = await screen.findByRole("dialog", { name: "Link Cell" });
    expect(within(dialog).getByTestId("sb-button-link-save")).toBeDisabled();
    await chooseInDialog(page, "sb-select-link-sheet", "Summary");
    await chooseInDialog(page, "sb-select-link-row", "Opening bales");
    await chooseInDialog(page, "sb-select-link-col", "Value");
    expect(within(dialog).getByText("Summary → Opening bales → Value")).toBeInTheDocument();
    expect(within(dialog).getByText("100")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("sb-button-link-save"));

    // Summary's cell already reads this one, so both now point at each other.
    const looped = screen.getByTestId("sb-linked-cell-0-0");
    expect(looped).toHaveTextContent(/^$/);
    expect(looped).toHaveAttribute("title", "");
    expect(screen.getByTestId("sb-footer-diff-0")).toHaveTextContent("20");
    await page.user.click(screen.getByTestId("sb-button-cell-menu-0-0"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Change link" }));
    expect(await screen.findByText("#CYCLE!")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("sb-button-link-cancel"));
    await page.user.click(screen.getByTestId("sb-button-cell-menu-0-0"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Remove link" }));
    expect(screen.getByRole("textbox", { name: "Bales Opening" })).toHaveValue("100");

    await openSummary(page);
    await page.user.click(screen.getByTestId("sb-button-cell-menu-1-0"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Jump to source page" }));
    expect(screen.getByRole("tab", { name: "Stock" })).toHaveAttribute("aria-selected", "true");
  });

  it("lets View Only users follow a link but not change it", async () => {
    const page = openStatusBuilder({ role: "View Only" });
    await openSummary(page);
    expect(screen.queryByRole("button", { name: /Delete page/ })).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("sb-button-cell-menu-0-0"));
    expect(await screen.findByRole("menuitem", { name: "Jump to source page" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Remove link" })).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("menuitem", { name: "Jump to source page" }));
    expect(screen.getByRole("tab", { name: "Stock" })).toHaveAttribute("aria-selected", "true");
    expect(page.writes()).toEqual([]);
  });
});

describe("Factory Sheets history, files and autosave", () => {
  it("lists the page's change history", async () => {
    const page = openStatusBuilder({
      api: (api) =>
        api.get("/api/factory/status-builder/log", ({ query }) =>
          query.get("sheetId") === "1"
            ? [
                { id: 1, sheetId: 1, sheetName: "Stock", rowLabel: "Bales", columnLabel: "Opening" },
                { id: 2, sheetId: 1, sheetName: "Stock", rowLabel: "Sacks", columnLabel: "Closing" },
              ].map((entry, i) => ({
                ...entry,
                oldValue: i === 0 ? "90" : null,
                newValue: i === 0 ? "100" : null,
                changedBy: "tester",
                createdAt: "2026-11-30T10:00:00.000Z",
              }))
            : []
        ),
    });
    await page.user.click(await screen.findByTestId("sb-button-view-history"));
    expect(await screen.findByTestId("sb-history-entry-1")).toHaveTextContent('BalesOpening"90" → "100"');
    expect(screen.getByTestId("sb-history-entry-2")).toHaveTextContent("SacksClosing(empty) → (empty)");
    expect(page.api.callsTo("GET", "/api/factory/status-builder/log")[0].query.get("limit")).toBe("200");
    await page.user.click(screen.getByRole("tab", { name: "Summary" }));
    expect(await screen.findByText("No changes recorded yet for this page.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("sb-button-view-sheet"));
    expect(await screen.findByTestId("sb-grid-table")).toBeInTheDocument();
  });

  it("imports an Excel file as the new pages, and reports a refused one", async () => {
    let calls = 0;
    const page = openStatusBuilder({
      api: (api) =>
        api.post(`${SHEETS}/import`, () => {
          calls += 1;
          return calls === 1 ? [{ ...SUMMARY, name: "Imported" }] : respond(400, { message: "Not a workbook" });
        }),
    });
    const input = await screen.findByLabelText("Import Excel");
    const file = new File(["PK"], "sheets.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    await page.user.upload(input, file);
    expect(await screen.findByText("1 page(s) imported.")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Imported"]);
    const [body] = page.sent("POST", `${SHEETS}/import`) as FormData[];
    expect((body.get("file") as File).name).toBe("sheets.xlsx");

    await page.user.upload(input, new File(["x"], "bad.xlsx"));
    expect(await screen.findByText("Not a workbook")).toBeInTheDocument();
  });

  it("refuses a template that is not an Excel file, and reports a failed export", async () => {
    const page = openStatusBuilder({
      api: (api) => {
        api.get(`${SHEETS}/template`, "not a workbook");
        api.get(`${SHEETS}/export`, respond(500, { message: "Export offline" }));
      },
    });
    await page.user.click(await screen.findByTestId("sb-button-download-template"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${SHEETS}/template`)).toHaveLength(1);

    await page.user.click(screen.getByTestId("sb-button-export-excel"));
    expect(await screen.findByText("Export offline")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${SHEETS}/export`)).toHaveLength(1);
  });

  it("autosaves quietly two seconds after the last change", async () => {
    const page = openStatusBuilder({ api: (api) => api.put(`${SHEETS}/:id`, { success: true }) });
    const cell = await screen.findByRole("textbox", { name: "Bales Closing" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.change(cell, { target: { value: "605" } });
    act(() => vi.advanceTimersByTime(1999));
    expect(page.api.callsTo("PUT", `${SHEETS}/1`)).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    vi.useRealTimers();
    expect(await screen.findByTestId("sb-text-autosaved")).toHaveTextContent(/^Autosaved /);
    expect(page.sent("PUT", `${SHEETS}/1`)).toEqual([
      { ...STOCK_BODY, rows: [{ ...STOCK_BODY.rows[0], cells: [100, 605, null, null] }, STOCK_BODY.rows[1]] },
    ]);
    expect(screen.queryByText("All pages saved.")).not.toBeInTheDocument();

    await page.user.click(screen.getByTestId("sb-button-save"));
    expect(await screen.findByText("All pages saved.")).toBeInTheDocument();
    expect(page.sent("PUT", `${SHEETS}/1`)).toHaveLength(1);
  });
});
