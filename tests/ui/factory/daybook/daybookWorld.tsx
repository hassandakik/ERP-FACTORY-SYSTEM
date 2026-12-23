/** The Factory daybook of one day, as the API returns its entries. */
import { screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryDaybook from "@/pages/factory/daybook/FactoryDaybook";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const DATE = "2026-06-15";
export const DAYBOOK = "/api/factory/daybook";
export const entry = (id: number, txType: string, changes = {}) => ({
  id,
  companyId: 1,
  txDate: DATE,
  txType,
  referenceId: null,
  referenceTable: null,
  description: `Entry ${id}`,
  metaJson: null,
  currencyCode: "USD",
  amountCurrency: "120.00",
  amountUsd: "120.00",
  fxRateToUsd: "1",
  optional: false,
  createdAt: `${DATE}T08:00:00.000Z`,
  createdBy: 1,
  ...changes,
});
export type Entry = ReturnType<typeof entry>;
export const daybookOf = (items: Entry[]) => ({ items, total: items.length, page: 1, totalPages: 1, limit: 250 });

export function openDaybook(items: Entry[], { api, ...options }: RenderPageOptions = {}) {
  window.history.replaceState(null, "", "/factory/daybook");
  sessionStorage.clear();
  return renderPage(<FactoryDaybook />, {
    appMode: "factory",
    company: { companyType: "factory" },
    route: "/factory/daybook",
    ...options,
    api: (fake) => {
      fake.get("/api/my-erp-pages", { hiddenErpCostFields: [] });
      fake.get(DAYBOOK, ({ query }) =>
        query.get("filterOptions") ? { types: [...new Set(items.map((item) => item.txType))] } : daybookOf(items)
      );
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
}

/** Opens the group of a transaction type and returns once its entries show. */
export async function openGroup(page: RenderedPage, txType: string) {
  await page.user.click(await screen.findByTestId(`button-toggle-condensed-${DATE}-${txType}`));
}
/** Opens the details of one entry. */
export async function viewEntry(page: RenderedPage, item: Entry) {
  await openGroup(page, item.txType);
  await page.user.click(await screen.findByTestId(`button-view-${item.id}`));
  return screen.findByTestId("dialog-view-entry");
}
export const dialogClosed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
