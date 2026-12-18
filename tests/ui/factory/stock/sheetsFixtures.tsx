/** Mount Sheets & Sacks over a small packaging stock. */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import FactorySheetsAndSacks from "@/pages/factory/factorysheetsandsacks/FactorySheetsAndSacks";
import type { SheetsAndSacksItem } from "@/pages/factory/factorysheetsandsacks/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const SHEETS_URL = "/api/factory/sheets-sacks";

function item(overrides: Partial<SheetsAndSacksItem> & Pick<SheetsAndSacksItem, "id" | "name" | "type">) {
  return {
    companyId: 1,
    size: null,
    quantity: "0",
    unitPrice: "0",
    packQty: null,
    pcsPerPack: null,
    rowColor: null,
    notes: null,
    createdAt: "2026-11-01T08:00:00Z",
    ...overrides,
  };
}

export const ITEMS: SheetsAndSacksItem[] = [
  item({
    id: 1,
    type: "Sheet",
    name: "Purple Sheet 50kg",
    size: "50kg",
    quantity: "1200",
    unitPrice: "0.25",
    packQty: 12,
    pcsPerPack: 100,
    rowColor: "#9b59b6",
    notes: "Top shelf",
  }),
  item({ id: 2, type: "Sack", name: "Grey Sack", quantity: "300", unitPrice: "1.5" }),
  item({ id: 3, type: "Other", name: "Strapping Tape", size: "1 roll", quantity: "0", unitPrice: "2" }),
];

export function openSheets(options: RenderPageOptions & { tab?: string } = {}): RenderedPage {
  const { tab, ...rest } = options;
  const route = "/factory/sheets-sacks" + (tab ? `?tab=${tab}` : "");
  // The tab lives in the browser address.
  window.history.replaceState(null, "", route);
  window.localStorage.clear();
  return renderPage(<FactorySheetsAndSacks />, {
    route,
    appMode: "factory",
    company: { companyType: "factory" },
    ...rest,
    api: (api) => {
      api.get(SHEETS_URL, ITEMS);
      api.get(SHEETS_URL + "/log", []);
      rest.api?.(api);
    },
  });
}

/** Cell texts of the stock row for an item. */
export async function stockRow(name: string): Promise<string[]> {
  const table = await screen.findByTestId("factory-sheets-sacks-table");
  const row = defined(within(table).getByText(name).closest("tr"), "...(table).getByText(name).closest('tr')");
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

/** The headline number and detail line of a KPI card. */
export function kpi(label: string): string {
  const title = screen.getByText(label, { selector: "span" });
  return (
    defined(
      defined(title.parentElement, "title.parentElement").nextElementSibling,
      "title.parentElement!.nextElementSibling"
    ).textContent ?? ""
  );
}
