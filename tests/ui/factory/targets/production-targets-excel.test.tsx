/**
 * Production Targets → Export Excel: choose the dates on a calendar (this
 * week, last week, the past four weeks or any days up to 12 weeks, never the
 * future), then each production day is fetched on its own and written to a
 * workbook — only the file download is replaced.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFromBuffer } from "@/lib/excelHelper";
import { respond } from "../../pageHarness";
import { TRACKING, dayQuery, mountTargets, pinClock, ready, trackingQueries } from "./productionTargetsPage";

const { downloadBlob } = vi.hoisted(() => ({ downloadBlob: vi.fn<(file: Blob, name: string) => void>() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));

beforeEach(() => {
  pinClock();
  downloadBlob.mockClear();
});
afterEach(() => vi.useRealTimers());

async function openExport(page: ReturnType<typeof mountTargets>) {
  await ready();
  await page.user.click(screen.getByTestId("button-export-production-weekly-excel"));
  return screen.findByRole("dialog", { name: "Choose production dates" });
}

async function sheetRows(name: string): Promise<unknown[][]> {
  await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
  const workbook = await readFromBuffer(await downloadBlob.mock.calls[0][0].arrayBuffer());
  const sheet = defined(workbook.getWorksheet(name), "workbook.getWorksheet(name)");
  const rows: unknown[][] = [];
  sheet.eachRow((row, number) => {
    if (number >= 5) rows.push((row.values as unknown[]).slice(1));
  });
  return rows;
}

describe("Production Targets — Excel export", () => {
  it("exports this week to today, one request per production day, with day and period totals", async () => {
    const page = mountTargets();
    const dialog = await openExport(page);
    expect(within(dialog).getByText("16/11/2026 — 18/11/2026")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("production-excel-confirm-export"));

    const overview = await sheetRows("Period Overview");
    expect(overview.slice(0, 5)).toEqual([
      [
        "Date",
        "Day",
        "Workers",
        "Absent",
        "Target",
        "Absent Target",
        "Expected",
        "Produced",
        "Difference",
        "Day Status",
      ],
      ["2026-11-16", "Monday", 5, 1, 26, 6, 20, 24, 4, "Open / live"],
      ["2026-11-17", "Tuesday", 5, 1, 26, 6, 20, 24, 4, "Open / live"],
      ["2026-11-18", "Wednesday", 5, 1, 26, 6, 20, 24, 4, "Open / live"],
      ["PERIOD TOTAL", "", "", "", 78, 18, 60, 72, 12, ""],
    ]);
    expect(trackingQueries(page)).toEqual(
      expect.arrayContaining([dayQuery("2026-11-16"), dayQuery("2026-11-17"), dayQuery("2026-11-18")])
    );
    expect(downloadBlob.mock.calls[0][1]).toMatch(/\.xlsx$/);
    expect(await screen.findByText("Weekly Excel exported")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("credits a linked team's bales once, shared between its members", async () => {
    const page = mountTargets();
    const dialog = await openExport(page);
    await page.user.click(screen.getAllByRole("button", { name: /November 18th, 2026/ })[0]);
    await page.user.click(screen.getAllByRole("button", { name: /November 18th, 2026/ })[0]);
    expect(within(dialog).getByText("18/11/2026 — 18/11/2026")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("production-excel-confirm-export"));

    const workers = await sheetRows("Worker Totals");
    expect(workers.slice(1, 6)).toEqual([
      // Worker, Code, Days, Present, Absent, Target, Absent Target, Expected, Unlinked, Linked credit, TOTAL, Linked days
      ["Ali", "", 1, 1, 0, 10, 0, 10, 12, 0, 12, 0],
      ["Bea", "", 1, 0, 1, 6, 6, 0, 0, 0, 0, 0],
      // Cid and Dan pressed 9 bales together: 5 to the lower worker ID, 4 to the other.
      ["Cid", "", 1, 1, 0, 5, 0, 5, 0, 5, 5, 1],
      ["Dan", "", 1, 1, 0, 5, 0, 5, 0, 4, 4, 1],
      ["Eve", "E5", 1, 1, 0, 0, 0, 0, 3, 0, 3, 0],
    ]);
  });

  it("offers last week and the past four weeks, and keeps the end date out of the future", async () => {
    const page = mountTargets();
    const dialog = await openExport(page);
    await page.user.click(within(dialog).getByTestId("production-excel-last-week"));
    expect(within(dialog).getByText("09/11/2026 — 15/11/2026")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("production-excel-last-four-weeks"));
    expect(within(dialog).getByText("22/10/2026 — 18/11/2026")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /November 19th, 2026/ })[0]).toBeDisabled();

    await page.user.click(screen.getAllByRole("button", { name: /November 2nd, 2026/ })[0]);
    expect(within(dialog).getByText("02/11/2026 — …")).toBeInTheDocument();
    expect(within(dialog).getByText("Now choose the end day on the calendar.")).toBeInTheDocument();
    expect(within(dialog).getByTestId("production-excel-confirm-export")).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("refuses more than 12 weeks", async () => {
    const page = mountTargets();
    const dialog = await openExport(page);
    await page.user.click(screen.getAllByRole("button", { name: /November 18th, 2026/ })[0]);
    // Walk the calendar back to August.
    for (let i = 0; i < 3; i += 1)
      await page.user.click(within(dialog).getByRole("button", { name: /previous month/i }));
    await page.user.click(screen.getAllByRole("button", { name: /August 3rd, 2026/ })[0]);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Select no more than 84 days (12 weeks).");
    expect(within(dialog).getByTestId("production-excel-confirm-export")).toBeDisabled();
  });

  it("reports a day that fails to load and downloads nothing", async () => {
    const page = mountTargets({
      api: (api) =>
        api.get(TRACKING, ({ query }) =>
          query.get("periodStart") === "2026-11-17"
            ? respond(500, { message: "Day 17 unavailable" })
            : { page: "production", rows: [] }
        ),
    });
    await screen.findByText("No matching factory staff.");
    await page.user.click(screen.getByTestId("button-export-production-weekly-excel"));
    const dialog = await screen.findByRole("dialog", { name: "Choose production dates" });
    await page.user.click(within(dialog).getByTestId("production-excel-confirm-export"));
    expect(await screen.findByText("Day 17 unavailable")).toBeInTheDocument();
    expect(screen.getAllByText("Weekly Excel export failed").length).toBeGreaterThan(0);
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});
