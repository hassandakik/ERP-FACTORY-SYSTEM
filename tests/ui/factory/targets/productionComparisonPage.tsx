/**
 * Page helpers for the Production Comparison screen.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect } from "vitest";
import ProductionComparison from "@/pages/factory/productioncomparison/ProductionComparison";
import type { ReportData } from "@/pages/factory/productioncomparison/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { A_FROM, A_TO, B_FROM, B_TO, REPORT_URL, serveReports } from "./productionComparisonFixtures";

export function mountComparison(
  options: Partial<RenderPageOptions> & { a?: ReportData; b?: ReportData; embedded?: boolean } = {}
): RenderedPage {
  const { a, b, embedded, api, ...rest } = options;
  return renderPage(<ProductionComparison embedded={embedded} />, {
    appMode: "factory",
    route: "/factory/production-comparison",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      serveReports(fake, a, b);
      api?.(fake);
    },
  });
}

/**
 * Switch to Custom and enter November 2026 against October 2026, then wait for
 * `ready` (default: Period B's own product is listed, so both periods are in).
 */
export async function chooseNovemberVsOctober(
  page: RenderedPage,
  ready: () => void = () => expect(screen.getByText("Loose Socks")).toBeInTheDocument()
): Promise<void> {
  const presets = screen.getByRole("group", { name: "Comparison period" });
  await page.user.click(within(presets).getByRole("button", { name: "Custom" }));
  const setRange = (period: string, from: string, to: string) => {
    const group = screen.getByRole("group", { name: period });
    fireEvent.change(within(group).getByLabelText("Start date"), { target: { value: from } });
    fireEvent.change(within(group).getByLabelText("End date"), { target: { value: to } });
  };
  setRange("Period A", A_FROM, A_TO);
  setRange("Period B", B_FROM, B_TO);
  await waitFor(ready);
}

/** Query strings sent for the production-value report, in order. */
export function reportQueries(page: RenderedPage): string[] {
  return page.api.callsTo("GET", REPORT_URL).map((call) => call.query.toString());
}

/** The value line of a stat card, found by its title. */
function statCard(title: string): HTMLElement {
  return screen.getByText(title).closest('[data-responsive-stat-card="true"]') as HTMLElement;
}

export function statValue(title: string): string | null {
  return within(statCard(title)).getByTestId(/^text-stat-value-/).textContent;
}

/** The small line under the value. */
export function statSub(title: string): string | null {
  return within(statCard(title)).getByTestId(/^text-stat-value-/).nextElementSibling?.textContent ?? null;
}

export function productRow(name: string): HTMLElement {
  const table = screen.getByTestId("table-production-comparison");
  return within(table).getByText(name).closest("tr") as HTMLElement;
}

export function cellsOf(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}
