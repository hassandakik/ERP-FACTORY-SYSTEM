/**
 * Bales history: day totals by kind, product groups with their quantity and
 * weight, filters that reach the request, date stepping, paging, exports and
 * the empty state.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { addDays, format } from "date-fns";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { choose, serveFile } from "../invoices/factoryTestKit";
import { BALES, DRESS_GROUP, expandGroup, lastQuery, openHistory, pageOf, rows, today } from "./balesHistoryFixtures";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

describe("Bales history list", () => {
  it("totals the day's bales and splits in-stock bales into regular, garbage and wipers", async () => {
    openHistory();
    expect(await screen.findByTestId("badge-total-bales")).toHaveTextContent("5 bales");
    expect(screen.getByTestId("badge-total-weight")).toHaveTextContent("170 kg");
    expect(screen.getByTestId("text-today-qty")).toHaveTextContent("1");
    expect(screen.getByTestId("text-today-kg")).toHaveTextContent("45.5 kg");
    expect(screen.getByTestId("text-today-garbage-qty")).toHaveTextContent("1");
    expect(screen.getByTestId("text-today-garbage-kg")).toHaveTextContent("60 kg");
    expect(screen.getByTestId("text-today-wipers-qty")).toHaveTextContent("2");
    expect(screen.getByTestId("text-today-wipers-kg")).toHaveTextContent("20 kg");
  });

  it("groups bales by product with their quantity, weight and statuses", async () => {
    const page = openHistory();
    const group = await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    expect(within(group).getByText("2 bales")).toBeInTheDocument();
    expect(within(group).getByText("90")).toBeInTheDocument();
    expect(within(group).getByText("IN STOCK")).toBeInTheDocument();
    expect(within(group).getByText("SOLD")).toBeInTheDocument();
    expect(screen.queryByTestId("row-bale-1")).not.toBeInTheDocument();
    // Removed bales and bales from another day are not listed.
    expect(screen.queryByText("REF-5")).not.toBeInTheDocument();
    await expandGroup(page, DRESS_GROUP);
    const bale = await screen.findByTestId("row-bale-1");
    expect(within(bale).getByText("REF-1")).toBeInTheDocument();
    expect(within(bale).getByText("45.5")).toBeInTheDocument();
    expect(within(bale).getByTestId("text-last-printed-1")).toHaveTextContent("Never");
    expect(screen.queryByTestId("row-bale-6")).not.toBeInTheDocument();
    await expandGroup(page, DRESS_GROUP);
    expect(screen.queryByTestId("row-bale-1")).not.toBeInTheDocument();
  });

  it("requests the chosen status and searches across dates", async () => {
    const page = openHistory();
    await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    expect(lastQuery(page)).toEqual({ date: today(), lite: "1", page: "1", limit: "100" });
    await choose(page, screen.getByTestId("select-status-filter"), "Sold");
    await waitFor(() =>
      expect(lastQuery(page)).toEqual({ date: today(), lite: "1", page: "1", limit: "100", status: "SOLD" })
    );
    expect(screen.getByTestId("badge-total-bales")).toHaveTextContent("1 bales");
    await page.user.type(screen.getByTestId("input-bales-search"), "REF-6");
    await waitFor(() =>
      expect(lastQuery(page)).toEqual({ lite: "1", page: "1", limit: "100", status: "SOLD", search: "REF-6" })
    );
  });

  it("steps the date backwards and forwards and clears it", async () => {
    const page = openHistory();
    await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    const yesterday = format(addDays(new Date(`${today()}T00:00:00`), -1), "yyyy-MM-dd");
    await page.user.click(screen.getByTestId("button-prev-date"));
    await waitFor(() => expect(lastQuery(page).date).toBe(yesterday));
    expect(screen.getByTestId("input-date-filter")).toHaveValue(yesterday);
    expect(await screen.findByText("No bales found")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-next-date"));
    expect(screen.getByTestId("input-date-filter")).toHaveValue(today());
    await page.user.click(screen.getByTestId("button-clear-date"));
    await waitFor(() => expect(lastQuery(page)).toEqual({ lite: "1", page: "1", limit: "100" }));
    // With no date every listed bale counts, including older ones.
    expect(await screen.findByTestId("badge-total-bales")).toHaveTextContent("6 bales");
    // From the undated list, stepping starts at today.
    await page.user.click(screen.getByTestId("button-prev-date"));
    expect(screen.getByTestId("input-date-filter")).toHaveValue(yesterday);
  });

  it("pages through the server's results", async () => {
    const page = openHistory({
      api: (api) =>
        api.get(BALES, ({ query }) =>
          pageOf(query.get("page") === "2" ? [rows[1]] : [rows[0]], { total: 150, totalPages: 2 })
        ),
    });
    expect(await screen.findByText(/Page 1 of 2/)).toHaveTextContent("Page 1 of 2 — 150 bales total");
    expect(screen.getByRole("button", { name: "Prev" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText(/Page 2 of 2/)).toBeInTheDocument();
    await waitFor(() => expect(lastQuery(page).page).toBe("2"));
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Prev" }));
    expect(await screen.findByText(/Page 1 of 2/)).toBeInTheDocument();
  });

  it("shows the empty state with a search hint", async () => {
    const page = openHistory({ items: [] });
    expect(await screen.findByText("No bales found")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-bales-search"), "nothing");
    expect(await screen.findByText("Try a different search term")).toBeInTheDocument();
  });

  it("downloads the day's bales and the names workbook", async () => {
    const page = openHistory();
    serveFile(page.api, `/api/factory/bales/export-full.xlsx?date=${today()}`, "PK\u0003\u0004 bales", XLSX);
    serveFile(page.api, "/api/factory/bales/export-names.xlsx", "PK\u0003\u0004 names", XLSX);
    await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    await page.user.click(screen.getByTestId("button-tools-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: `Export Excel (Bales, ${today()})` }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloads.downloadBlob.mock.calls[0][1]).toMatch(/^bales.*\.xlsx$/);
    expect(await (downloads.downloadBlob.mock.calls[0][0] as Blob).text()).toBe("PK\u0003\u0004 bales");
    await page.user.click(screen.getByTestId("button-tools-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel (Names)" }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(2));
    expect(downloads.downloadBlob.mock.calls[1][1]).toMatch(/^bale-names.*\.xlsx$/);
    expect(page.writes()).toEqual([]);
  });

  it("exports the stock register for a date range and reports a failed export", async () => {
    const page = openHistory();
    serveFile(
      page.api,
      "/api/factory/bales/stock-register.xlsx?from=2026-11-01&to=2026-11-30",
      "PK\u0003\u0004 reg",
      XLSX
    );
    await page.user.click(await screen.findByTestId("button-export-stock-register"));
    const dialog = await screen.findByRole("dialog", { name: "Export Stock Register" });
    await page.user.type(within(dialog).getByTestId("input-export-from"), "2026-11-01");
    await page.user.type(within(dialog).getByTestId("input-export-to"), "2026-11-30");
    await page.user.click(within(dialog).getByTestId("button-confirm-export"));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloads.downloadBlob.mock.calls[0][1]).toMatch(/^stock-register.*\.xlsx$/);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    page.api.get("/api/factory/bales/stock-register.xlsx", respond(500, { message: "Register unavailable" }));
    await page.user.click(screen.getByTestId("button-export-stock-register"));
    const again = await screen.findByRole("dialog");
    // Blank dates export everything.
    await page.user.clear(within(again).getByTestId("input-export-from"));
    await page.user.clear(within(again).getByTestId("input-export-to"));
    await page.user.click(within(again).getByTestId("button-confirm-export"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Export Stock Register" })).toBeInTheDocument();
  });
});
