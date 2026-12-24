/** Fixtures and user steps shared by the owner-intelligence screen tests. */
import type { ReactElement } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_PREFERENCES, preferencesSchema } from "@shared/factoryIntelligence/requests";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { DetailPage, IntelligenceReport, ReportKpi, ReportTable } from "@shared/factoryIntelligence/report";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FeaturePage from "@/pages/factory/owner-intelligence/FeaturePages";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi, FakeHandler } from "../../fakeApi";

export const SUITE = "/api/factory/intelligence-suite";
export const kpi = (id: string, label: string, changes: Partial<ReportKpi> = {}): ReportKpi => ({
  id,
  label,
  value: 100,
  kind: "count",
  source: "recorded",
  note: `How ${label} is calculated.`,
  ...changes,
});

/** Stock by item as the dead-stock report lists it. */
export const itemsTable: ReportTable = {
  id: "items",
  title: "Items in stock",
  note: "Demand is finalized orders.",
  columns: [
    { id: "key", label: "Article code", kind: "text" },
    { id: "label", label: "Item", kind: "text" },
    { id: "classification", label: "Classification", kind: "text" },
    { id: "bales", label: "Bales", kind: "bales" },
    { id: "cost", label: "Stock cost", kind: "money" },
    { id: "last_sale", label: "Last sale", kind: "date" },
    { id: "destinations", label: "Destinations sold to", kind: "text", optional: true },
  ],
  rows: [
    {
      key: "A1",
      label: "Shirt mix",
      classification: "Potential Dead Stock",
      bales: 10,
      cost: 500,
      last_sale: null,
      destinations: "Beira",
    },
    {
      key: "B1",
      label: "Trouser mix",
      classification: "Confirmed by Owner",
      bales: 8,
      cost: 400,
      last_sale: "2026-03-05",
      destinations: null,
    },
    {
      key: "C1",
      label: "Hat mix",
      classification: "Fast Moving",
      bales: 2,
      cost: null,
      last_sale: "2026-03-06",
      destinations: null,
    },
  ],
  total: { key: "Total", bales: 20, cost: 900 },
  detail: { item: "key" },
};

export function reportOf<Extra extends object>(
  feature: IntelligenceFeatureKey,
  changes: Partial<IntelligenceReport> & Extra
) {
  return {
    feature,
    title: "Test report",
    period: { from: "2026-03-01", to: "2026-03-31" },
    timezone: "Africa/Kigali",
    currency: "USD",
    generatedAt: "2026-04-02T09:00:00Z",
    costsHidden: false,
    warnings: [],
    kpis: [],
    charts: [],
    tables: [],
    ...changes,
  };
}

/** One page of bales, as the paged details endpoint answers. */
export function balePage(page: number, pageSize: number, total: number): DetailPage {
  const first = (page - 1) * pageSize + 1;
  const count = Math.max(0, Math.min(pageSize, total - first + 1));
  return {
    columns: [
      { id: "reference", label: "Barcode", kind: "text" },
      { id: "item_name", label: "Item", kind: "text" },
      { id: "day", label: "Production date", kind: "date" },
      { id: "kg", label: "KG", kind: "kg" },
      { id: "price", label: "Price", kind: "money" },
    ],
    rows: Array.from({ length: count }, (_, index) => ({
      reference: `FB${String(first + index).padStart(5, "0")}`,
      item_name: "Shirt mix",
      day: "2026-03-02",
      kg: 50.5,
      price: index === 0 ? null : 100,
    })),
    total,
    page,
    pageSize,
  };
}
export const serveBales =
  (total: number): FakeHandler =>
  ({ query }) =>
    balePage(Number(query.get("page")), Number(query.get("pageSize")), total);

export interface FeatureOptions extends RenderPageOptions {
  report?: FakeHandler;
  /** Shows this part of the feature instead of its page. */
  content?: ReactElement;
  preferences?: Partial<typeof DEFAULT_PREFERENCES>;
}
/** Opens one feature page as an owner of a factory company. */
export function openFeature(
  feature: IntelligenceFeatureKey,
  { report, content, preferences, api, ...options }: FeatureOptions = {}
) {
  let layout = { ...DEFAULT_PREFERENCES, ...preferences };
  return renderPage(content ?? <FeaturePage feature={feature} />, {
    role: "Owner",
    appMode: "factory",
    company: { companyType: "factory" },
    confirmHost: true,
    ...options,
    api: (fake: FakeApi) => {
      fake.get(`${SUITE}/${feature}/preferences`, () => layout);
      fake.put(`${SUITE}/${feature}/preferences`, ({ body }) => {
        const next = preferencesSchema.safeParse(body);
        if (!next.success) return respond(400, { message: "Invalid request" });
        layout = next.data;
        return layout;
      });
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      if (report) fake.get(`${SUITE}/${feature}/report`, report);
      api?.(fake);
    },
  });
}
export type FeatureScreen = ReturnType<typeof openFeature>;

/** Chooses one option of a drop-down list named `label`. */
export async function choose(page: FeatureScreen, label: string, option: string, scope: HTMLElement = document.body) {
  await page.user.click(await within(scope).findByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}
export const type = (label: string | RegExp, value: string, scope: HTMLElement = document.body) =>
  fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
export const press = async (page: FeatureScreen, name: string | RegExp, scope: HTMLElement = document.body) =>
  page.user.click(await within(scope).findByRole("button", { name }));
/** Query values of every request to `path`, oldest first. */
export const asked = (page: FeatureScreen, path: string) =>
  page.api.callsTo("GET", `${SUITE}/${path}`).map((call) => Object.fromEntries(call.query));
/** Waits until a write to `path` was sent and returns the last body. */
export async function lastWrite(page: FeatureScreen, method: "POST" | "PUT" | "DELETE", path: string, count = 1) {
  await waitFor(() => expect(page.sent(method, `${SUITE}/${path}`)).toHaveLength(count));
  return page.sent(method, `${SUITE}/${path}`)[count - 1];
}
/** The cells of the row that holds `text`, as read on screen. */
export const cellsOf = (text: string | RegExp | HTMLElement, scope: HTMLElement = document.body) => {
  const row = (text instanceof HTMLElement ? text : within(scope).getByText(text)).closest("tr");
  if (!row) throw new Error(`No table row around ${String(text)}`);
  return Array.from(row.cells).map((cell) => cell.textContent);
};
