/**
 * Physical stock count lifecycle: review, recount, cancel and finalize send the
 * exact transition, the finalized count shows its variance report, the history
 * exports as CSV, and read-only roles can look but not change anything.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import type { RenderedPage } from "../pageHarness";
import { BASE, PAGE, REPORT, openStockCount, session } from "./retail-stock-count-page";

const mocks = vi.hoisted(() => ({ downloadFromUrl: vi.fn(async () => undefined) }));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: mocks.downloadFromUrl,
}));

beforeEach(() => mocks.downloadFromUrl.mockClear());

async function openSession(page: RenderedPage) {
  await page.user.click(await screen.findByTestId("stock-count-session"));
  await screen.findByRole("heading", { name: /SC-0077/ });
}

describe("Retail stock count — review and finalize", () => {
  it.each([
    ["Send to review", "review", {}, false],
    ["Recount flagged", "recount", {}, false],
    // Cancelling a count is destructive, so it is confirmed first.
    ["Cancel", "cancel", { reason: "Canceled from stock count screen" }, true],
  ])("sends %s as the %s transition", async (button, action, body, confirms) => {
    const page = openStockCount({
      confirmHost: true,
      api: (api) => api.post(`${BASE}/:id/:action`, { session: session() }),
    });
    await openSession(page);
    await page.user.click(screen.getByRole("button", { name: button }));
    if (confirms) {
      expect(page.writes()).toEqual([]);
      await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    }
    expect(await screen.findByText(`Stock count ${action}`)).toBeInTheDocument();
    expect(page.api.callsTo("POST", `${BASE}/:id/:action`).map((call) => [call.path, call.body])).toEqual([
      [`${BASE}/77/${action}`, body],
    ]);
  });

  it("disables the transition buttons while one is being sent, so a double click sends once", async () => {
    let release: () => void = () => undefined;
    const page = openStockCount({
      api: (api) =>
        api.post(
          `${BASE}/:id/:action`,
          () => new Promise((resolve) => (release = () => resolve({ session: session() })))
        ),
    });
    await openSession(page);
    await page.user.click(screen.getByRole("button", { name: "Send to review" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Send to review" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Recount flagged" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Send to review" }));
    release();
    expect(await screen.findByText("Stock count review")).toBeInTheDocument();
    expect(page.api.callsTo("POST", `${BASE}/:id/:action`)).toHaveLength(1);
  });

  it("starts counting a draft and reports a failed transition", async () => {
    const page = openStockCount({
      detail: session({ status: "draft", lines: [] }),
      api: (api) => api.post(`${BASE}/:id/:action`, respond(409, { message: "Already started" })),
    });
    await openSession(page);
    expect(
      screen.getByText("No lines yet — send the draft into counting to snapshot expected quantities.")
    ).toBeInTheDocument();
    expect(screen.queryByTestId("stock-count-scan")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Start counting" }));
    expect(await screen.findByText("Action failed")).toBeInTheDocument();
    expect(page.api.callsTo("POST", `${BASE}/:id/:action`)[0].path).toBe(`${BASE}/77/start`);
  });

  it("finalizes with the uncounted and variance confirmations and the trimmed note", async () => {
    const page = openStockCount({
      api: (api) => api.post(`${BASE}/:id/finalize`, { session: session({ status: "finalized", movementCount: 2 }) }),
    });
    await openSession(page);
    await page.user.click(screen.getByRole("button", { name: "Finalize" }));
    const dialog = screen.getByRole("dialog", { name: "Finalize SC-0077" });
    expect(dialog).toHaveTextContent(
      "2/3 lines counted · variance 0 units. Finalization writes one stock movement per counted line and cannot be repeated."
    );
    await page.user.click(within(dialog).getByLabelText("Leave 1 uncounted lines untouched"));
    await page.user.click(within(dialog).getByLabelText("I confirm the 2 variance lines are correct"));
    await page.user.type(within(dialog).getByLabelText("Notes (optional)"), "  Shelf A  ");
    await page.user.click(within(dialog).getByRole("button", { name: "Finalize count" }));
    expect(await screen.findByText("2 inventory movements were written by this count.")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/:id/finalize`)).toEqual([
      { allowUncounted: true, confirmVariance: true, notes: "Shelf A" },
    ]);
    expect(screen.queryByRole("dialog", { name: "Finalize SC-0077" })).toBeNull();
  });

  it("keeps the finalize dialog open with the server's reason when finalization is refused", async () => {
    const page = openStockCount({
      api: (api) => api.post(`${BASE}/:id/finalize`, respond(422, { message: "Confirm the variance lines" })),
    });
    await openSession(page);
    await page.user.click(screen.getByRole("button", { name: "Finalize" }));
    const dialog = screen.getByRole("dialog", { name: "Finalize SC-0077" });
    await page.user.click(within(dialog).getByRole("button", { name: "Finalize count" }));
    expect(await screen.findByText("Finalize failed")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/:id/finalize`)).toEqual([{ allowUncounted: false, confirmVariance: false }]);
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Finalize SC-0077" })).toBeNull();
  });

  it("shows the variance report of a finalized count", async () => {
    const page = openStockCount({
      sessions: [session({ status: "finalized" })],
      detail: session({ status: "finalized", finalizedAt: "2026-12-02T10:00:00Z", movementCount: 2 }),
    });
    await openSession(page);
    expect(await screen.findByText("Variance report — SC-0077")).toBeInTheDocument();
    const report = defined(
      screen.getByRole("columnheader", { name: "Sales during count" }).closest("table"),
      "...les during count' }).closest('table')"
    );
    const rows = within(report).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Linen ShirtBlue · M · ZR-000153-2-1-1",
      "Denim SkirtBlack · S · ZR-000224202",
      "Silk ScarfRed · One Size · ZR-00031————",
    ]);
    expect(screen.getByTestId("stock-count-finalized")).toHaveTextContent(
      /2 movements written to the ledger · 2 variance lines\./
    );
    expect(screen.queryByRole("button", { name: "Finalize" })).toBeNull();
    expect(screen.getAllByTestId("stock-count-line-recount").every((box) => (box as HTMLInputElement).disabled)).toBe(
      true
    );
  });

  it("summarises a finalized count with every line counted and no variance", async () => {
    const clean = {
      status: "finalized" as const,
      countedLineCount: 3,
      uncountedLineCount: 0,
      varianceLineCount: 0,
      varianceQuantityTotal: 0,
    };
    const page = openStockCount({ sessions: [session(clean)], detail: session(clean) });
    await openSession(page);
    const finalized = await screen.findByTestId("stock-count-finalized");
    expect(finalized).toHaveTextContent(/3 movements written to the ledger\.$/);
    expect(finalized).not.toHaveTextContent(/variance lines/);
    expect(screen.queryByText(/uncounted/)).toBeNull();
  });

  it("filters the complete finalized line list without changing the session totals", async () => {
    const page = openStockCount({
      sessions: [session({ status: "finalized" })],
      detail: session({ status: "finalized", finalizedAt: "2026-12-02T10:00:00Z", movementCount: 2 }),
    });
    await openSession(page);
    expect(screen.getByTestId("retail-stock-count-lines-mobile-product")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("retail-stock-count-lines-desktop-product"));
    const picker = await screen.findByRole("dialog", { name: "Product column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "Linen Shirt · Zara · LS-1" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    const lines = screen.getAllByTestId("stock-count-line");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toHaveTextContent("Linen Shirt");
    expect(lines[0]).toHaveTextContent("53-2");
    expect(screen.getByText(/Showing 1 of 3 finalized count lines/)).toBeInTheDocument();
    expect(screen.getAllByText("Lines").find((element) => element.tagName === "DIV")?.parentElement).toHaveTextContent(
      "Lines3"
    );
    expect(
      screen.getAllByText("Counted").find((element) => element.tagName === "DIV")?.parentElement
    ).toHaveTextContent("Counted2 · 1 uncounted");
    expect(page.writes()).toEqual([]);
  });

  it("lists the count history with its variance totals and opens a past count", async () => {
    const page = openStockCount();
    const summary = await screen.findByText("Net variance (units)");
    expect(summary.parentElement).toHaveTextContent("Net variance (units)-3");
    expect(screen.getByText("Variance value").parentElement).toHaveTextContent("Variance value-42.75");
    const history = defined(
      screen.getByRole("columnheader", { name: "Finalized" }).closest("table"),
      "...name: 'Finalized' }).closest('table')"
    );
    const rows = within(history).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent(/^SC-0070FinalizedDowntown Store32-3 · -42.75/);
    expect(rows[1]).toHaveTextContent(/^SC-0077Counting#4320 · -12.5—$/);
    await page.user.click(rows[1]);
    expect(await screen.findByRole("heading", { name: /SC-0077/ })).toBeInTheDocument();
  });

  it("exports the count history for the chosen location as CSV", async () => {
    const page = openStockCount();
    await screen.findByText("Net variance (units)");
    await page.user.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(mocks.downloadFromUrl).toHaveBeenCalledTimes(1));
    expect(mocks.downloadFromUrl).toHaveBeenCalledWith("/api/pos/retail/stock-counts/report?format=csv&locationId=4", {
      fileName: expect.stringMatching(/^stock-count-report.*\.csv$/),
    });
    mocks.downloadFromUrl.mockRejectedValueOnce(new Error("Disk full"));
    await page.user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(screen.getByText("Disk full")).toBeInTheDocument();
  });

  it("lets a View Only user read a count but not start, count or finalize", async () => {
    const page = openStockCount({ role: "View Only" });
    await openSession(page);
    expect(screen.queryByRole("button", { name: "New count" })).toBeNull();
    expect(screen.queryByTestId("stock-count-scan")).toBeNull();
    expect(screen.queryByTestId("stock-count-line-quantity")).toBeNull();
    for (const name of ["Send to review", "Recount flagged", "Finalize", "Cancel"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.getAllByTestId("stock-count-line-recount").every((box) => (box as HTMLInputElement).disabled)).toBe(
      true
    );
    expect(screen.getAllByTestId("stock-count-line")[0]).toHaveTextContent("53-2");
    expect(page.writes()).toEqual([]);
  });

  it("filters the paged report with the same controls at phone width", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    const page = openStockCount({
      api: (api) =>
        api.get(PAGE, ({ query }) => {
          if (query.get("headerField")) return { values: ["SC-0070", "SC-0077"], nextOffset: null };
          const report = query.get("pageSize") === "25";
          const items = report ? (query.get("headerFilters") ? [REPORT.sessions[0]] : REPORT.sessions) : [session()];
          return {
            items,
            total: items.length,
            page: 1,
            pageSize: Number(query.get("pageSize")),
            totalPages: 1,
            summary: REPORT.summary,
          };
        }),
    });
    const toolbar = await screen.findByRole("toolbar", { name: "Stock count report column controls" });
    await page.user.click(within(toolbar).getByTestId("stock-count-report-session"));
    const picker = await screen.findByRole("dialog", { name: "Session column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "SC-0070" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", PAGE).at(-1)?.query.get("headerFilters")).toContain('"session"')
    );
    // At phone width the report renders one card per session instead of a table.
    const results = toolbar.parentElement?.querySelector('[data-data-table="cards"]');
    expect(results).toHaveTextContent("SC-0070");
    expect(results).not.toHaveTextContent("SC-0077");
  });

  it("shows nothing for a company that is not a retail company", async () => {
    const page = openStockCount({ company: { companyType: "erp" } });
    await waitFor(() => expect(screen.queryByText("Physical stock count")).toBeNull());
    expect(page.api.callsTo("GET", BASE)).toEqual([]);
  });
});
