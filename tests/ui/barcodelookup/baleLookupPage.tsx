/** Mount Barcode Lookup in the factory with one bale, and look its reference up. */
import { screen } from "@testing-library/react";
import type { FakeHandler } from "../fakeApi";
import BarcodeLookup from "@/pages/barcodelookup/BarcodeLookup";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const REF = "REF200001";
export const LOOKUP = `/api/lookup/reference/${REF}`;

export const label = {
  id: 1,
  companyId: 1,
  referenceNumber: REF,
  articleCode: "SH-1",
  productionBaleId: 71,
  approxWeightKg: "45.000",
  pieces: 1,
  printedAt: "2026-08-10T10:00:00.000Z",
  printedByUserId: "9",
  printedByName: "Amina",
  scannedAt: null,
};

export const bale = (over: Record<string, unknown> = {}) => ({
  id: 71,
  referenceNumber: REF,
  baleCode: "B-71",
  status: "IN_STOCK",
  weightKg: "45.500",
  costPerKg: "1",
  totalCost: "45.5",
  productName: "Shirts",
  grade: "A",
  stockEntryDate: "2026-08-10",
  pressedAt: null,
  finalizedAt: null,
  workerName: "Joseph",
  createdAt: "2026-08-10T10:00:00.000Z",
  updatedAt: "2026-08-11T10:00:00.000Z",
  deletedAt: null,
  ...over,
});

export const lookup = (over: Record<string, unknown> = {}) => ({
  labelPrint: label,
  product: { id: 7, name: "Shirts", code: "SH", articleCode: "SH-1", active: true },
  baleInfo: bale(),
  locationInfo: { id: 3, name: "Main store", city: null, state: null },
  pressingBatch: null,
  mixBatch: null,
  containers_used: [],
  loadedOnOrder: null,
  auditHistory: [],
  ...over,
});

export async function openBale(result: FakeHandler, options: RenderPageOptions = {}): Promise<RenderedPage> {
  const page = renderPage(<BarcodeLookup />, {
    appMode: "factory",
    role: "Admin",
    ...options,
    api: (api) => {
      api.get(LOOKUP, result);
      options.api?.(api);
    },
  });
  await page.user.type(screen.getByTestId("input-lookup-search"), `${REF}{Enter}`);
  await screen.findByRole("heading", { name: "Bale Reference Details" });
  return page;
}
