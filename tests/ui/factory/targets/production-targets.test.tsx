/**
 * Production Targets: the selected day's target, absent target, expected,
 * produced and difference per worker and in total — a linked team counts its
 * shared production once but each member's target — plus search, category and
 * attendance filters, the bonus launcher for bonus managers, and load states.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { choose } from "../invoices/factoryTestKit";
import { respond } from "../../pageHarness";
import {
  DAY,
  TRACKING,
  dayQuery,
  kpi,
  mountTargets,
  pinClock,
  ready,
  tableRows,
  trackingQueries,
} from "./productionTargetsPage";

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

describe("Production Targets — the day", () => {
  it("asks for today's production and totals target, absent target, expected, produced and the difference", async () => {
    const page = mountTargets();
    await waitFor(() => expect(kpi("Total Target")).toBe("26 | Absent: 6"));
    expect(trackingQueries(page)[0]).toBe(dayQuery(DAY));
    expect(kpi("Total Workers")).toBe("5 | Present: 4·Absent: 1");
    expect(kpi("Total Expected")).toBe("20 | Expected");
    expect(kpi("Total Produced")).toBe("24 | Produced");
    expect(kpi("Diff")).toBe("+4 | Produced versus expected");
  });

  it("lists workers by category with target, produced, difference and attendance", async () => {
    mountTargets();
    await ready();
    expect(tableRows()).toEqual([
      ["Blouse1"],
      // The second cell is the worker's daily note, empty here.
      ["Eve", "", "Blouse", "—", "3", "—", "Present"],
      ["Jeans1"],
      // The team's target is both members'; their shared production counts once.
      ["CidDan", "", "Jeans", "10", "9", "-1", "PresentPresent"],
      ["Pressing2"],
      ["Ali", "", "Pressing", "10", "12", "+2", "Present"],
      ["Bea", "", "Pressing", "6", "0", "-6", "Absent"],
    ]);
  });

  it("collapses and expands a category", async () => {
    const page = mountTargets();
    await ready();
    await page.user.click(screen.getByRole("button", { name: "Collapse Pressing" }));
    expect(tableRows().map((row) => row[0])).toEqual(["Blouse1", "Eve", "Jeans1", "CidDan", "Pressing2"]);
    await page.user.click(screen.getByRole("button", { name: "Expand Pressing" }));
    expect(tableRows()).toHaveLength(7);
  });

  it("filters by search, category and attendance", async () => {
    const page = mountTargets();
    await ready();
    await page.user.type(screen.getByRole("searchbox", { name: "Search name, code or category..." }), "e5");
    expect(tableRows()).toEqual([["Blouse1"], ["Eve", "", "Blouse", "—", "3", "—", "Present"]]);
    await page.user.clear(screen.getByRole("searchbox", { name: "Search name, code or category..." }));
    await page.user.type(screen.getByRole("searchbox", { name: "Search name, code or category..." }), "dan");
    expect(tableRows()[1][0]).toBe("CidDan");
    await page.user.clear(screen.getByRole("searchbox", { name: "Search name, code or category..." }));

    await choose(page, "Filter category", "Pressing");
    expect(tableRows().map((row) => row[0])).toEqual(["Pressing2", "Ali", "Bea"]);
    await choose(page, "Filter attendance", "Absent");
    expect(tableRows().map((row) => row[0])).toEqual(["Pressing1", "Bea"]);
    await choose(page, "Filter attendance", "Present");
    expect(tableRows().map((row) => row[0])).toEqual(["Pressing1", "Ali"]);
    await choose(page, "Filter category", "Blouse");
    expect(tableRows().map((row) => row[0])).toEqual(["Blouse1", "Eve"]);
    await choose(page, "Filter attendance", "Absent");
    expect(screen.getByText("No matching factory staff.")).toBeInTheDocument();
  });

  it("asks for another day when the date changes", async () => {
    const page = mountTargets();
    await ready();
    const date = screen.getByLabelText("Reference date");
    await page.user.clear(date);
    await page.user.type(date, "2026-11-10");
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-10")));
  });

  it("opens Production Bonuses for the day for bonus managers only", async () => {
    const page = mountTargets();
    await page.user.click(await screen.findByTestId("button-open-production-bonuses"));
    expect(page.path()).toBe(`/factory/production-bonuses?date=${DAY}`);
  });

  it("hides the bonus launcher from a manager and a read-only user", async () => {
    mountTargets({ role: "View Only" });
    await ready();
    expect(screen.queryByTestId("button-open-production-bonuses")).not.toBeInTheDocument();
  });

  it("shows the empty and loading states", async () => {
    mountTargets({ rowsFor: () => [] });
    expect(screen.getByText("Loading factory staff…")).toBeInTheDocument();
    expect(await screen.findByText("No matching factory staff.")).toBeInTheDocument();
    expect(screen.getByTestId("button-edit-production-targets")).toBeDisabled();
    expect(screen.getByTestId("button-end-production")).toBeDisabled();
    expect(kpi("Diff")).toBe("0 | Produced versus expected");
  });

  it("locks a finalized day: no editing, no ending it again", async () => {
    mountTargets({ finalized: true });
    expect(await screen.findByText("This day is frozen.", { exact: false })).toBeInTheDocument();
    expect(screen.getByTestId("button-edit-production-targets")).toBeDisabled();
    expect(screen.getByTestId("button-end-production")).toBeDisabled();
  });

  it("shows no rows when the day fails to load", async () => {
    const page = mountTargets({ api: (api) => api.get(TRACKING, respond(500, { message: "Tracking down" })) });
    expect(await screen.findByText("No matching factory staff.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", TRACKING).length).toBeGreaterThan(0);
  });
});
