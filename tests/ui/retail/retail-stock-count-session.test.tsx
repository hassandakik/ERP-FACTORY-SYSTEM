/**
 * Physical stock count: starting a count, the expected / counted / difference
 * numbers of each line, scanning and keying counts, and the exact requests
 * each action sends.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import type { RenderedPage } from "../pageHarness";
import { BASE, PAGE, openStockCount, session } from "./retail-stock-count-page";

async function openSession(page: RenderedPage) {
  await page.user.click(await screen.findByTestId("stock-count-session"));
  return await screen.findByRole("heading", { name: /SC-0077/ });
}

function lineRows() {
  return screen.getAllByTestId("stock-count-line");
}

describe("Retail stock count — counting", () => {
  it("says when there is no count yet at the location", async () => {
    const page = openStockCount({ sessions: [] });
    expect(await screen.findByText("No stock counts yet at this location.")).toBeInTheDocument();
    expect(screen.getByText("Start a count or pick a session to continue.")).toBeInTheDocument();
    expect(screen.getByTestId("stock-count-location")).toHaveTextContent("Downtown Store");
    await waitFor(() =>
      expect(page.api.callsTo("GET", PAGE).filter((call) => call.query.get("locationId") === "4")).toHaveLength(2)
    );
    expect(new Set(page.api.callsTo("GET", PAGE).map((call) => call.query.get("pageSize")))).toEqual(
      new Set(["20", "25"])
    );
  });

  it("starts a count with every variant snapshotted and opens it", async () => {
    const page = openStockCount({ sessions: [], api: (api) => api.post(BASE, session()) });
    await screen.findByText("No stock counts yet at this location.");
    await page.user.click(screen.getByLabelText("Include variants with no stock here"));
    await page.user.click(screen.getByRole("button", { name: "New count" }));
    expect(await screen.findByText("SC-0077 · 3 lines snapshotted.")).toBeInTheDocument();
    expect(page.sent("POST", BASE)).toEqual([{ locationId: 4, includeAllVariants: true, startNow: true }]);
    expect(await screen.findByRole("heading", { name: /SC-0077/ })).toBeInTheDocument();
  });

  it("explains why a count could not start", async () => {
    const page = openStockCount({
      sessions: [],
      api: (api) => api.post(BASE, respond(409, { message: "A count is already open here" })),
    });
    await screen.findByText("No stock counts yet at this location.");
    await page.user.click(screen.getByRole("button", { name: "New count" }));
    expect(await screen.findByText("Could not start the count")).toBeInTheDocument();
    expect(screen.getByText(/A count is already open here/)).toBeInTheDocument();
  });

  it("shows expected, counted and the difference for every line", async () => {
    const page = openStockCount();
    await openSession(page);
    expect(screen.getByText("2 · 1 uncounted")).toBeInTheDocument();
    expect(
      within(
        defined(
          screen.getByText("Variance", { selector: "div" }).parentElement,
          "...', { selector: 'div' }).parentElement"
        )
      ).getByText("0 · -12.5")
    ).toBeInTheDocument();
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map(
          (cell) => (cell.querySelector("input[type=number]") as HTMLInputElement | null)?.value ?? cell.textContent
        );
    expect(lineRows().map(cells)).toEqual([
      ["Linen ShirtZara · LS-1", "Blue", "M", "ZR-0001", "5", "3", "-2", "Variance", "", ""],
      ["Denim SkirtZara · DS-1", "Black", "S", "ZR-0002", "2", "4", "+2", "Variance· recount", "Back shelf", ""],
      ["Silk ScarfZara · SS-1", "Red", "One Size", "ZR-0003", "1", "", "—", "Uncounted", "", ""],
    ]);
    expect(within(lineRows()[1]).getByTestId("stock-count-line-recount")).toBeChecked();
  });

  it("adds one unit per scanned barcode", async () => {
    const page = openStockCount({
      api: (api) => api.post(`${BASE}/:id/scan`, { session: session(), line: { status: "counted" } }),
    });
    await openSession(page);
    const scan = screen.getByTestId("stock-count-scan");
    expect(screen.getByRole("button", { name: "Count 1" })).toBeDisabled();
    await page.user.type(scan, "  ZR-0003 {Enter}");
    expect(await screen.findByText("Quantity incremented by 1.")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/:id/scan`)).toEqual([{ barcode: "ZR-0003", quantity: 1, mode: "increment" }]);
    expect(page.api.callsTo("POST", `${BASE}/:id/scan`)[0].path).toBe(`${BASE}/77/scan`);
    expect(scan).toHaveValue("");
  });

  it("flags a scanned item that was not in the snapshot, and reports a rejected scan", async () => {
    let scans = 0;
    const page = openStockCount({
      api: (api) =>
        api.post(`${BASE}/:id/scan`, () =>
          ++scans === 1
            ? { session: session(), line: { unexpected: true } }
            : respond(404, { message: "Unknown barcode" })
        ),
    });
    await openSession(page);
    await page.user.type(screen.getByTestId("stock-count-scan"), "NEW-1{Enter}");
    expect(await screen.findByText("Unexpected item counted")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("stock-count-scan"), "BAD-1");
    await page.user.click(screen.getByRole("button", { name: "Count 1" }));
    expect(await screen.findByText("Scan rejected")).toBeInTheDocument();
    expect(screen.getByTestId("stock-count-scan")).toHaveValue("BAD-1");
  });

  it("saves a keyed quantity and a recount flag for one line", async () => {
    const page = openStockCount({ api: (api) => api.patch(`${BASE}/:id/lines/:lineId`, session()) });
    await openSession(page);
    const [first, , third] = lineRows();
    const quantity = within(third).getByTestId("stock-count-line-quantity");
    await page.user.type(quantity, "6");
    await page.user.tab();
    await page.user.click(within(first).getByTestId("stock-count-line-recount"));
    await waitFor(() => expect(page.sent("PATCH", `${BASE}/:id/lines/:lineId`)).toHaveLength(2));
    expect(page.sent("PATCH", `${BASE}/:id/lines/:lineId`)).toEqual([
      { countedQuantity: 6 },
      { recountRequired: true },
    ]);
    expect(page.api.callsTo("PATCH", `${BASE}/:id/lines/:lineId`).map((call) => call.path)).toEqual([
      `${BASE}/77/lines/3`,
      `${BASE}/77/lines/1`,
    ]);
  });

  it("does not save an unchanged, blank or negative quantity", async () => {
    const page = openStockCount({
      api: (api) => api.patch(`${BASE}/:id/lines/:lineId`, respond(422, { message: "Line locked" })),
    });
    await openSession(page);
    const [first, , third] = lineRows();
    await page.user.click(within(first).getByTestId("stock-count-line-quantity"));
    await page.user.tab();
    await page.user.click(within(third).getByTestId("stock-count-line-quantity"));
    await page.user.tab();
    await page.user.type(within(third).getByTestId("stock-count-line-quantity"), "-4");
    await page.user.tab();
    expect(page.writes()).toEqual([]);

    await page.user.clear(within(first).getByTestId("stock-count-line-quantity"));
    await page.user.type(within(first).getByTestId("stock-count-line-quantity"), "9");
    await page.user.tab();
    expect(await screen.findByText("Could not update the line")).toBeInTheDocument();
  });
});
