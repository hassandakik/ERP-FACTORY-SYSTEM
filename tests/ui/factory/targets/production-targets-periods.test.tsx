/**
 * Production Targets over a week or a month: targets and attendance summed
 * from each day, absent targets taken out of the expected output, missing
 * daily targets flagged (and the difference withheld), and a custom range of
 * up to 31 days picked on the calendar.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { choose } from "../invoices/factoryTestKit";
import {
  dayQuery,
  kpi,
  mountTargets,
  pinClock,
  ready,
  tableRows,
  trackingQueries,
  worker,
} from "./productionTargetsPage";

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

const weekRows = () => [
  worker(1, "Ali", { targetBales: 60, producedBales: 70, absentDays: 0, periodDays: 6, absentTargetBales: 0 }),
  worker(2, "Bea", { targetBales: 36, producedBales: 20, absentDays: 2, periodDays: 6, absentTargetBales: 12 }),
  worker(5, "Eve", {
    category: "Blouse",
    targetBales: null,
    producedBales: 18,
    absentDays: 0,
    periodDays: 6,
    missingTargetDays: 6,
  }),
];

const dayButton = (label: RegExp) => screen.getAllByRole("button", { name: label })[0];

describe("Production Targets — week and month", () => {
  it("sums the week: expected leaves out absent targets, and missing targets withhold the difference", async () => {
    const page = mountTargets({ rowsFor: weekRows });
    await ready();
    await choose(page, "Period", "Weekly");
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-16", "2026-11-22", "weekly")));
    await waitFor(() => expect(kpi("Total Target")).toBe("96 | Absent: 12"));
    expect(kpi("Total Workers")).toBe("3 | Present: 2·Absent: 1");
    expect(kpi("Total Expected")).toBe("84 | Expected");
    expect(kpi("Total Produced")).toBe("108 | Produced");
    expect(kpi("Diff")).toBe("— | Missing targets in selected period");
    expect(screen.getByText(/^6 worker-day targets are not configured in this range\./)).toHaveAttribute(
      "role",
      "status"
    );

    expect(tableRows()).toEqual([
      ["Blouse1"],
      ["Eve", "Blouse", "—", "18", "—", "Present"],
      ["Pressing2"],
      ["Ali", "Pressing", "60", "70", "+10", "Present"],
      // 36 target less 12 absent target = 24 expected; 20 produced.
      ["Bea", "Pressing", "36", "20", "-4", "Absent 2/6"],
    ]);
    expect(screen.getByText(/Targets and attendance are summed from each date/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-end-production")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-open-production-bonuses")).not.toBeInTheDocument();
  });

  it("filters the week by attendance using absent days", async () => {
    const page = mountTargets({ rowsFor: weekRows });
    await ready();
    await choose(page, "Period", "Weekly");
    await waitFor(() => expect(kpi("Total Target")).toBe("96 | Absent: 12"));
    await choose(page, "Filter attendance", "Absent");
    expect(tableRows().map((row) => row[0])).toEqual(["Pressing1", "Bea"]);
  });

  it("asks for the whole month, and sends Edit Daily Targets back to the day", async () => {
    const page = mountTargets({ rowsFor: weekRows });
    await ready();
    await choose(page, "Period", "Monthly");
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-01", "2026-11-30", "monthly")));
    expect(screen.getByTestId("button-production-targets-date-range")).toHaveTextContent("2026-11-01 — 2026-11-30");
    await page.user.click(await screen.findByRole("button", { name: /Edit Daily Targets/ }));
    expect(await screen.findByLabelText("Reference date")).toHaveValue("2026-11-18");
  });

  it("picks a custom range on the calendar, applies it and resets to the full week", async () => {
    const page = mountTargets({ rowsFor: weekRows });
    await ready();
    await choose(page, "Period", "Weekly");
    await page.user.click(await screen.findByTestId("button-production-targets-date-range"));
    const dialog = await screen.findByRole("dialog", { name: "Choose Production Targets dates" });
    expect(within(dialog).getByText("2026-11-16 — 2026-11-22")).toBeInTheDocument();
    await page.user.click(dayButton(/November 17th, 2026/));
    expect(within(dialog).getByText("2026-11-17 — select end date")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Apply range" })).toBeDisabled();
    await page.user.click(dayButton(/November 19th, 2026/));
    await page.user.click(within(dialog).getByRole("button", { name: "Apply range" }));

    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-17", "2026-11-19", "weekly")));
    await page.user.click(screen.getByTestId("button-reset-production-targets-date-range"));
    expect(screen.getByTestId("button-production-targets-date-range")).toHaveTextContent("2026-11-16 — 2026-11-22");
    expect(page.writes()).toEqual([]);
  });

  it("refuses a range longer than 31 days", async () => {
    const page = mountTargets({ rowsFor: weekRows });
    await ready();
    await choose(page, "Period", "Weekly");
    await page.user.click(await screen.findByTestId("button-production-targets-date-range"));
    const dialog = await screen.findByRole("dialog", { name: "Choose Production Targets dates" });
    await page.user.click(dayButton(/November 1st, 2026/));
    await page.user.click(dayButton(/December 5th, 2026/));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Select up to 31 days. Choose a closer end date.");
    expect(within(dialog).getByRole("button", { name: "Apply range" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trackingQueries(page).some((query) => query.includes("periodStart=2026-11-01&periodEnd=2026-12"))).toBe(
      false
    );
  });
});

it("moves a weekly production report by a whole week", async () => {
  const page = mountTargets({ rowsFor: weekRows });
  await ready();
  await choose(page, "Period", "Weekly");
  await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-16", "2026-11-22", "weekly")));
  const previous = screen.getByRole("button", { name: "Previous week" });
  await waitFor(() => expect(previous).toBeEnabled());
  await page.user.click(previous);
  await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-09", "2026-11-15", "weekly")));
});
