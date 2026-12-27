/** Mount the Factory Proformas list (Invoicing → Proformas) for one customer's proformas. */
import React from "react";
import { screen, within } from "@testing-library/react";
import FactoryProformas from "@/pages/factory/factory-proformas/FactoryProformas";
import type { Customer, Proforma, ProformaLine } from "@/pages/factory/factory-proformas/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const ACME: Customer = { id: 5, legalName: "Acme Traders", balance: 0, balanceSide: "Dr" };
export const BETA: Customer = { id: 6, legalName: "Beta Imports", balance: 0, balanceSide: "Dr" };

export function line(overrides: Partial<ProformaLine> & Pick<ProformaLine, "id">): ProformaLine {
  return {
    proformaId: 11,
    articleCode: "A-" + overrides.id,
    productName: "Item " + overrides.id,
    quantity: 1,
    pricePerBale: "0",
    weightPerBaleKg: null,
    pricingMode: "per_bale",
    pricePerKg: null,
    ...overrides,
  };
}

export const SUMMER_LINES: ProformaLine[] = [
  line({
    id: 101,
    articleCode: "A-101",
    productName: "Mixed Cotton",
    quantity: 10,
    pricePerBale: "45.50",
    weightPerBaleKg: "50",
  }),
  line({
    id: 102,
    articleCode: "B-202",
    productName: "White Cotton",
    quantity: 4,
    pricePerBale: "0",
    pricingMode: "per_kg",
    pricePerKg: "1.25",
    weightPerBaleKg: "80.5",
  }),
];

export function proforma(overrides: Partial<Proforma> & Pick<Proforma, "id" | "name">): Proforma {
  return {
    customerId: ACME.id,
    companyId: 1,
    destination: "MALI",
    isActive: true,
    createdAt: "2026-03-01T10:00:00Z",
    updatedAt: "2026-03-01T10:00:00Z",
    lines: [],
    ...overrides,
  };
}

export const SUMMER = proforma({
  id: 11,
  name: "Summer Pricing",
  lineCount: 2,
  totalQty: 14,
  totalWeightKg: 822,
  totalAmount: 857.5,
});
export const WINTER = proforma({
  id: 12,
  name: "Winter Pricing",
  destination: null,
  lineCount: 1,
  totalQty: 3,
  totalWeightKg: 150,
  totalAmount: 120,
  updatedAt: "2026-04-15T10:00:00Z",
});
export const OLD = proforma({
  id: 13,
  name: "Old Pricing",
  isActive: false,
  lineCount: 5,
  totalQty: 99,
  totalAmount: 999,
});

export const SUMMARY_URL = "/api/factory/customer-proformas";

export interface OpenOptions extends RenderPageOptions {
  /** Customer preselected through ?customerId= (as Invoicing links do). Default ACME. */
  customerId?: number | null;
  expandProformaId?: number;
  proformas?: Proforma[];
  detail?: Record<number, Proforma>;
}

export function openProformas(options: OpenOptions = {}): RenderedPage {
  const { customerId = ACME.id, expandProformaId, proformas = [SUMMER, WINTER, OLD], detail, ...rest } = options;
  const params = new URLSearchParams();
  if (customerId) params.set("customerId", String(customerId));
  if (expandProformaId) params.set("expandProformaId", String(expandProformaId));
  const search = params.toString() ? "?" + params.toString() : "";
  // The page reads ?customerId= from the browser address, not the router.
  window.history.replaceState(null, "", "/factory/invoicing" + search);
  const details: Record<number, Proforma> = { [SUMMER.id]: { ...SUMMER, lines: SUMMER_LINES }, ...detail };
  return renderPage(<FactoryProformas />, {
    route: "/factory/invoicing" + search,
    appMode: "factory",
    company: { companyType: "factory" },
    ...rest,
    api: (api) => {
      api.get("/api/factory/customers", [ACME, BETA]);
      api.get(SUMMARY_URL, proformas);
      api.get(
        "/api/factory/customer-proformas/:id",
        ({ params: p }) => details[Number(p.id)] ?? { ...proforma({ id: Number(p.id), name: "?" }) }
      );
      rest.api?.(api);
    },
  });
}

export function card(id: number): HTMLElement {
  return screen.getByTestId(`card-proforma-${id}`);
}

/** Expand a proforma card and wait for its lines (or empty/error state). */
export async function expand(page: RenderedPage, id: number): Promise<HTMLElement> {
  await page.user.click(await screen.findByTestId(`button-expand-proforma-${id}`));
  return card(id);
}

export async function openCardMenu(page: RenderedPage, id: number, item: "Rename" | "Transfer customer" | "Delete") {
  await page.user.click(screen.getByTestId(`button-proforma-menu-${id}`));
  await page.user.click(await screen.findByRole("menuitem", { name: item }));
}

export async function chooseOption(page: RenderedPage, trigger: HTMLElement, name: string) {
  await page.user.click(trigger);
  await page.user.click(await screen.findByRole("option", { name }));
}

export function dialog(name: string | RegExp): HTMLElement {
  return screen.getByRole("dialog", { name });
}

export { within };
