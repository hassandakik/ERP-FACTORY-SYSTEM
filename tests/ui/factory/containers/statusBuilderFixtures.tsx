/** Fixtures and the mount helper for the Factory Sheets (status builder) tab. */
import React from "react";
import FactoryStatusBuilder from "@/pages/factory/dailyproductionreport/FactoryStatusBuilder";
import type { ApiSheet, CellLink } from "@/pages/factory/factorystatusbuilder/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const SHEETS = "/api/factory/status-builder/sheets";

function link(sourceRowId: string, sourceColumnId: string): CellLink {
  return { type: "status_builder_cell", sourceSheetId: "sheet_1", sourceRowId, sourceColumnId };
}

export const OPENING_LINK = link("r_bales", "c_open");
export const BROKEN_LINK = link("gone", "c_open");

/** Two rows of opening / closing counts with DIFF and TOTAL columns. */
export const STOCK: ApiSheet = {
  id: 1,
  companyId: 1,
  name: "Stock",
  orderIndex: 0,
  columns: [
    { id: "c_open", label: "Opening" },
    { id: "c_close", label: "Closing" },
    { id: "c_diff", label: "DIFF" },
    { id: "c_total", label: "TOTAL" },
  ],
  rows: [
    { id: "r_bales", label: "Bales", cells: [100, 60, null, null] },
    { id: "r_day", label: "2026-11-30", cells: [{ value: 20 }, "-", null, null] },
  ],
  updatedAt: "2026-11-30T10:00:00.000Z",
};

/** A page pulling one value from Stock, and one link whose source row is gone. */
export const SUMMARY: ApiSheet = {
  id: 2,
  companyId: 1,
  name: "Summary",
  orderIndex: 1,
  columns: [{ id: "s_val", label: "Value" }],
  rows: [
    { id: "s_open", label: "Opening bales", cells: [{ value: null, link: OPENING_LINK }] },
    { id: "s_broken", label: "Old", cells: [{ value: 5, link: BROKEN_LINK }] },
  ],
  updatedAt: "2026-11-30T10:00:00.000Z",
};

/** The saved form of Stock as the page PUTs it back. */
export const STOCK_BODY = {
  name: "Stock",
  columns: STOCK.columns,
  rows: [
    { id: "r_bales", label: "Bales", cells: [100, 60, null, null] },
    { id: "r_day", label: "2026-11-30", cells: [20, "-", null, null] },
  ],
};

export interface StatusBuilderOptions extends RenderPageOptions {
  sheets?: ApiSheet[];
}

export function openStatusBuilder(options: StatusBuilderOptions = {}): RenderedPage {
  const { sheets = [STOCK, SUMMARY], ...rest } = options;
  // Hidden columns are remembered per browser; start each test with none.
  window.localStorage.clear();
  return renderPage(<FactoryStatusBuilder />, {
    appMode: "factory",
    route: "/factory/production-report",
    ...rest,
    api: (api) => {
      api.get(SHEETS, sheets);
      rest.api?.(api);
    },
  });
}
