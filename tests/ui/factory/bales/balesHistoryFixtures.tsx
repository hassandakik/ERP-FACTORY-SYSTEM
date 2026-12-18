/**
 * Shared set-up for the Bales history (Bales hub → Bales tab) tests: a day of
 * bales in several statuses, grouped by product, served through the real
 * query layer.
 */
import { defined } from "@shared/defined";
import { screen } from "@testing-library/react";
import BalesHistory from "@/pages/factory/baleshistory/BalesHistory";
import type { BaleRow, BalesPage } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
import { renderPage, type RenderPageOptions, type RenderedPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

export const BALES = "/api/factory/bales";
export const today = () => new Date().toLocaleDateString("en-CA");

export function baleRow(id: number, over: Partial<BaleRow["bale"]> = {}, product?: BaleRow["product"]): BaleRow {
  return {
    bale: {
      id,
      referenceNumber: `REF-${id}`,
      baleCode: `B-${id}`,
      articleCode: "HMD-101",
      category: "Dresses",
      productName: "LADY DRESS",
      quantity: 1,
      weightKg: "45.5",
      status: "IN_STOCK",
      stockEntryDate: today(),
      createdAt: null,
      ...over,
    },
    product: product === undefined ? { name: "LADY DRESS", articleCode: "HMD-101", sellingPrice: "30" } : product,
    mixBatch: null,
    lastPrintedAt: null,
  };
}

export const rows: BaleRow[] = [
  baleRow(1),
  baleRow(2, { weightKg: "44.5", status: "SOLD" }),
  baleRow(3, { productName: "Garbage Bales", articleCode: "HMD-160", category: "Garbage", weightKg: "60" }, null),
  baleRow(
    4,
    { productName: "WIPERS MIX", articleCode: "HMD-170", category: "Wipers", weightKg: "20", quantity: 2 },
    null
  ),
  baleRow(5, { status: "REMOVED" }),
  baleRow(6, { stockEntryDate: "2020-01-01" }),
];

export const pageOf = (items: BaleRow[], extra: Partial<BalesPage> = {}): BalesPage => ({
  items,
  total: items.length,
  page: 1,
  limit: 100,
  totalPages: 1,
  ...extra,
});

export function openHistory(options: RenderPageOptions & { items?: BaleRow[] } = {}): RenderedPage {
  const { api, items = rows, ...rest } = options;
  return renderPage(<BalesHistory />, {
    appMode: "factory",
    route: "/factory/bales-history",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(BALES, pageOf(items));
      fake.get("/api/factory/label-design-colors", []);
      api?.(fake);
    },
  });
}

/** Expand a product group so its individual bale rows are listed. */
export async function expandGroup(page: RenderedPage, key: string): Promise<void> {
  await page.user.click(await screen.findByTestId(`button-toggle-group-${key}`));
}

export const DRESS_GROUP = "LADY DRESS|||HMD-101";

export const lastQuery = (page: RenderedPage) =>
  Object.fromEntries(
    defined(page.api.callsTo("GET", BALES).at(-1), "page.api.callsTo('GET', BALES).at(-1)").query.entries()
  );
