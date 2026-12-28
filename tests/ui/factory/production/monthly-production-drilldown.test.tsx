import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { readFromBuffer } from "@/lib/excelHelper";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { respond } from "../../fakeApi";
import { BALES, BALES_ROUTE, WORKERS, openBales, openWorkers } from "./monthlyProductionFixtures";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const cells = (row: Element) => [...row.querySelectorAll("td")].map((cell) => cell.textContent);
const tableRows = (selector: string) => [...document.querySelectorAll(selector)].map(cells);

describe("Monthly production by worker", () => {
  it("asks for the item and months and shows bales and weight per worker with totals", async () => {
    const page = openWorkers();
    expect(await screen.findByRole("heading", { name: "Summer Mix A" })).toBeInTheDocument();
    expect(
      Object.fromEntries(page.api.callsTo("GET", "/api/factory/monthly-production-matrix/workers")[0].query)
    ).toEqual({
      productId: "1",
      months: "2026-10,2026-11",
    });
    expect(tableRows("table tbody tr, table tfoot tr")).toEqual([
      ["Amos Banda", "30", "20", "4,500.5", "50"],
      ["Unassigned(no worker recorded)", "10", "5", "1,350", "15"],
      ["Total (all workers)", "40", "25", "5,850.5", "65"],
    ]);
    expect(screen.getByText("Total produced bales").nextSibling).toHaveTextContent("65");
    expect(screen.getByText("Total weight (kg)").nextSibling).toHaveTextContent("5,850.5");
    expect(screen.getByText("Workers / unassigned").nextSibling).toHaveTextContent("2");
  });

  it("filters workers by name and shows when nobody matches", async () => {
    const page = openWorkers();
    await screen.findByTestId("worker-production-bales-7");
    await page.user.type(screen.getByRole("searchbox", { name: "Search workers" }), "amos");
    expect(tableRows("table tbody tr").map((row) => row[0])).toEqual(["Amos Banda"]);
    await page.user.type(screen.getByRole("searchbox", { name: "Search workers" }), "zz");
    expect(screen.getAllByText("No workers match your search.")).toHaveLength(2);
  });

  it("filters worker month columns on both layouts and retains full totals", async () => {
    const page = openWorkers();
    await screen.findByTestId("worker-production-bales-7");
    await page.user.click(screen.getByTestId("monthly-production-worker-desktop-2026-10"));
    const picker = await screen.findByRole("dialog", { name: "Oct 2026 column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "30" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.queryByTestId("worker-production-bales-0")).toBeNull();
    expect(screen.queryByTestId("worker-mobile-bales-0")).toBeNull();
    expect(screen.getByTestId("worker-production-bales-7")).toBeInTheDocument();
    expect(screen.getByText("Total produced bales").nextSibling).toHaveTextContent("65");
    expect(tableRows("table tfoot tr")).toEqual([["Total (all workers)", "40", "25", "5,850.5", "65"]]);
  });

  it("opens one month's bales for a worker and remembers the months to return to", async () => {
    const page = openWorkers();
    await page.user.click(await screen.findByRole("button", { name: "View 30 bales for Amos Banda in Oct 2026" }));
    expect(page.path()).toBe(BALES_ROUTE);
  });

  it("opens all of a worker's bales and goes back to the matrix", async () => {
    const page = openWorkers();
    await page.user.click(await screen.findByRole("button", { name: "View 15 bales for Unassigned" }));
    expect(page.path()).toBe("/factory/monthly-production-matrix/1/bales/0?months=2026-10%2C2026-11&name=Unassigned");
    page.unmount();
    const again = openWorkers();
    await again.user.click(await screen.findByRole("button", { name: "Back to monthly matrix" }));
    expect(again.path()).toBe("/factory/monthly-production-matrix?months=2026-10%2C2026-11");
  });

  it("exports the worker rows and the totals line", async () => {
    const page = openWorkers({
      api: (api) =>
        api.get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Test Co",
        }),
    });
    await screen.findByTestId("worker-production-bales-7");
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob] = downloads.downloadBlob.mock.calls[0] as [Blob, string];
    const sheet = (await readFromBuffer(await blob.arrayBuffer())).worksheets[0];
    const values: unknown[][] = [];
    sheet.eachRow((row) => values.push((row.values as unknown[]).slice(1)));
    const header = values.findIndex((row) => row[0] === "Worker");
    expect(values.slice(header)).toEqual([
      ["Worker", "Oct 2026", "Nov 2026", "Weight (kg)", "Total bales"],
      ["Amos Banda", 30, 20, 4500.5, 50],
      ["Unassigned", 10, 5, 1350, 15],
      ["Total (all workers)", 40, 25, 5850.5, 65],
    ]);
  });

  it("shows the server message and retries", async () => {
    const page = openWorkers({ workers: respond(500, { message: "Worker report offline" }) });
    expect(await screen.findByText("Worker report offline")).toBeInTheDocument();
    page.api.get("/api/factory/monthly-production-matrix/workers", WORKERS);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("worker-production-bales-7")).toBeInTheDocument();
  });

  it("shows the standard message when the server gives no reason", async () => {
    openWorkers({ workers: respond(500, {}) });
    expect(await screen.findByText("Unable to load production details")).toBeInTheDocument();
  });

  it("refuses an invalid month selection without asking the server", async () => {
    const page = openWorkers({ route: "/factory/monthly-production-matrix/1/workers?months=2026-13" });
    expect(await screen.findByText("Invalid item or month selection.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix/workers")).toEqual([]);
  });
});

describe("Produced bales for one worker", () => {
  it("groups the worker's bales by production date with quantity and weight", async () => {
    const page = openBales();
    expect(await screen.findByText(/Worker:/)).toHaveTextContent("SUM-A · Worker: Amos Banda");
    expect(
      Object.fromEntries(page.api.callsTo("GET", "/api/factory/monthly-production-matrix/bales")[0].query)
    ).toEqual({
      productId: "1",
      months: "2026-10",
      workerId: "7",
      page: "1",
      view: "condensed",
    });
    expect(tableRows("[data-testid=bales-condensed-table] tbody tr")).toEqual([
      ["2026-10-03", "Summer Mix A", "18", "1,624.5"],
      ["2026-10-04", "Summer Mix A", "12", "1,083"],
    ]);
    expect(screen.getByText("Total produced bales").nextSibling).toHaveTextContent("30");
  });

  it("switches to individual bales and adds the next ones", async () => {
    const page = openBales();
    await screen.findByTestId("bales-condensed-table");
    await page.user.click(screen.getByTestId("bales-view-detailed"));
    expect(await screen.findByTestId("bales-detailed-table")).toBeInTheDocument();
    expect(tableRows("[data-testid=bales-detailed-table] tbody tr")).toEqual([
      ["REF-0101", "BL-101", "2026-10-03", "Summer Mix ASUM-A", "90.25", "1", "Summer · A", "Main Store", "In Stock"],
      ["REF-0102", "BL-102", "2026-10-04", "Summer Mix ASUM-A", "90.25", "1", "Summer", "—", "SOLD OUT"],
    ]);
    expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix/bales")[1].query.get("view")).toBe(
      "detailed"
    );
    await page.user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix/bales").at(-1)?.query.get("page")).toBe(
        "2"
      )
    );
    expect(within(screen.getByTestId("monthly-production-bales-mobile")).getByText("REF-0101")).toBeInTheDocument();
  });

  it("shows a dash for a bale with no stock entry or finalized date", async () => {
    const undated = { ...BALES.bales[0], stockEntryDate: null, finalizedAt: null };
    const page = openBales({ bales: { ...BALES, bales: [undated] } });
    await screen.findByTestId("bales-condensed-table");
    await page.user.click(screen.getByTestId("bales-view-detailed"));
    await screen.findByTestId("bales-detailed-table");
    expect(tableRows("[data-testid=bales-detailed-table] tbody tr")[0][2]).toBe("—");
  });

  it("requests server facets and filters detailed bales before pagination", async () => {
    const page = openBales();
    await screen.findByTestId("bales-condensed-table");
    page.api.get("/api/factory/monthly-production-matrix/bales", ({ query }) => {
      if (query.get("headerField") === "reference") return { values: ["REF-0101", "REF-0102"], nextOffset: null };
      const headerFilters = query.get("headerFilters");
      return headerFilters
        ? { ...BALES, view: "detailed", totalRows: 1, unfilteredRows: 30, headerFilters, bales: [BALES.bales[0]] }
        : BALES;
    });
    await page.user.click(screen.getByTestId("bales-view-detailed"));
    await screen.findByTestId("bales-detailed-table");
    await page.user.click(screen.getByTestId("monthly-production-bale-filter-reference"));
    const picker = await screen.findByRole("dialog", { name: "Reference number column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "REF-0101" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(await screen.findByTestId("monthly-production-bale-filtered")).toHaveTextContent("Matching 1 of 30");
    expect(tableRows("[data-testid=bales-detailed-table] tbody tr")).toHaveLength(1);
    expect(screen.getByText("Total produced bales").nextSibling).toHaveTextContent("30");
    expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix/bales").at(-1)?.query.get("page")).toBe("1");
  });

  it("returns to the worker list for the months it came from", async () => {
    const page = openBales();
    await page.user.click(await screen.findByRole("button", { name: "Back to workers" }));
    expect(page.path()).toBe("/factory/monthly-production-matrix/1/workers?months=2026-10%2C2026-11");
  });

  it("shows an empty bale list", async () => {
    openBales({ bales: { ...BALES, totalBales: 0, totalWeightKg: "0", totalRows: 0, groups: [], bales: [] } });
    expect(await screen.findAllByText("No bales for this worker in the selected months.")).toHaveLength(2);
  });

  it("shows the load error with a retry", async () => {
    const page = openBales({ bales: respond(500, { message: "Bales offline" }) });
    expect(await screen.findByText("Bales offline")).toBeInTheDocument();
    page.api.get("/api/factory/monthly-production-matrix/bales", BALES);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("bales-condensed-table")).toBeInTheDocument();
  });

  it("refuses a negative worker id", async () => {
    const page = openBales({ route: "/factory/monthly-production-matrix/1/bales/-1?months=2026-10" });
    expect(await screen.findByText("Invalid worker or month selection.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix/bales")).toEqual([]);
  });
});
