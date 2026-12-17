/**
 * Fixtures and helpers for the Production Targets screen (Stock Entry →
 * Production Targets). The clock is pinned to Wednesday 18 November 2026 so
 * the default day, week and month are fixed.
 */
import { defined } from "@shared/defined";
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";
import FactoryProductionTargets from "@/pages/factory/bale-stock-entry/FactoryProductionTargets";
import type { ProductionResponse, ProductionRow } from "@/pages/factory/factoryProductionTargetsModel";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

export const TRACKING = "/api/factory/staff-tracking";
export const BULK = "/api/factory/staff-tracking/bulk";
export const DAY = "2026-11-18";

/** Fake only `Date`, so timers, promises and user events stay real. */
export function pinClock(): void {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-18T09:00:00Z") });
}

export function worker(personId: number, name: string, extra: Partial<ProductionRow> = {}): ProductionRow {
  return {
    personType: "worker",
    personId,
    name,
    code: null,
    category: "Pressing",
    targetBales: 10,
    producedBales: 0,
    status: "Present",
    notes: "",
    active: true,
    ...extra,
  };
}

/** Ali beats his target, Bea is absent, Cid and Dan press as one team, Eve has no target. */
export const dayRows: ProductionRow[] = [
  worker(1, "Ali", { targetBales: 10, producedBales: 12 }),
  worker(2, "Bea", { targetBales: 6, producedBales: 0, status: "Absent" }),
  worker(3, "Cid", { category: "Jeans", targetBales: 5, producedBales: 9, linkGroupId: 7, linkedWorkerIds: [3, 4] }),
  worker(4, "Dan", { category: "Jeans", targetBales: 5, producedBales: 9, linkGroupId: 7, linkedWorkerIds: [3, 4] }),
  worker(5, "Eve", { category: "Blouse", code: "E5", targetBales: null, producedBales: 3 }),
];

export function snapshot(start: string, end: string, rows: ProductionRow[], extra: Partial<ProductionResponse> = {}) {
  return {
    page: "production" as const,
    periodType: start === end ? ("daily" as const) : ("weekly" as const),
    periodStart: start,
    periodEnd: end,
    finalized: false,
    rows,
    ...extra,
  };
}

export type TargetsOptions = Partial<RenderPageOptions> & {
  rowsFor?: (start: string, end: string, periodType: string) => ProductionRow[];
  finalized?: boolean;
};

export function mountTargets(options: TargetsOptions = {}): RenderedPage {
  const { rowsFor = () => dayRows, finalized = false, api, ...rest } = options;
  return renderPage(<FactoryProductionTargets />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(TRACKING, ({ query }) => {
        const start = query.get("periodStart") ?? "";
        const end = query.get("periodEnd") ?? "";
        return snapshot(start, end, rowsFor(start, end, query.get("periodType") ?? ""), { finalized });
      });
      api?.(fake);
    },
  });
}

/** The value shown on a KPI card. */
export function kpi(label: string): string {
  const card = screen
    .getByText(label, { selector: "[data-responsive-stat-card] span" })
    .closest("[data-responsive-stat-card]") as HTMLElement;
  const value = defined(
    card.querySelector("[data-testid^='text-stat-value-']"),
    "...('[data-testid^='text-stat-value-']')"
  ).textContent;
  return `${value} | ${defined(card.querySelector(".border-t"), "card.querySelector('.border-t')").textContent}`;
}

/** Each visible table row as its cell texts (category rows are one cell). */
export function tableRows(): string[][] {
  const table = screen.getAllByRole("table")[0];
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent ?? "")
    );
}

export function trackingQueries(page: RenderedPage): string[] {
  return page.api.callsTo("GET", TRACKING).map((call) => call.query.toString());
}

export const dayQuery = (start: string, end = start, type = "daily") =>
  `page=production&periodType=${type}&periodStart=${start}&periodEnd=${end}`;

/** Wait until the day's rows are listed. */
export async function ready(group = "Pressing"): Promise<void> {
  await screen.findByRole("button", { name: `Collapse ${group}` });
}
