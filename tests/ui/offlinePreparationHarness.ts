import { vi } from "vitest";
import { _testOnly_resetCompanyCacheScope, activateCompanyCacheScope } from "@/lib/companyCacheScope";
import { installOfflineBackgroundTransport } from "@/lib/offline/offlineBackgroundTransport";
import * as pageSnapshots from "@/lib/offline/offlinePageSnapshots";
import type { PageReadContext } from "@/lib/offline/offlinePageSnapshots";
import * as preparationSelections from "@/lib/offline/offlinePreparationSelections";
import type { OfflinePreparationSelections } from "@/lib/offline/offlinePreparationSelections";

/**
 * Single-capture preparation through the real modules: the real company read
 * fence (activated for company 7), the real background-transport slot (given a
 * fake fetch), and spies on the saved selection and on the IndexedDB-backed
 * page snapshot store, which jsdom cannot open.
 */
export const preparationActor = { companyId: 7, userId: "actor-a" };

type SingleCapture = OfflinePreparationSelections["singleCapture"];

const NOTHING_SELECTED: SingleCapture = {
  containers: false,
  accounts: false,
  parties: false,
  posCustomers: false,
  priceListLocationId: null,
  combinedInventory: false,
  netPositionToDate: null,
  netProfitStartDate: null,
  netProfitEndDate: null,
  supplierProfit: null,
  salesComparison: null,
  salesSummary: null,
  openingStockLocationIds: null,
  transferHistory: null,
  stockInSales: null,
  itemMarket: null,
  stockQueryPage: null,
  offloadSearch: null,
  locationStockMovements: null,
  ledgerMonthly: null,
  ledgerPeriod: null,
  posDaybook: null,
};

/** A saved selection for the preparation actor with only the given single captures chosen. */
export function selectionWith(singleCapture: Partial<SingleCapture>): OfflinePreparationSelections {
  return {
    basis: "offline-preparation-selections-v1",
    ...preparationActor,
    daybook: {
      enabled: false,
      startDate: "2026-12-11",
      endDate: "2026-12-11",
      sort: "desc",
      hideHistoricalOtw: false,
      pageSize: 100,
    },
    inventory: { enabled: false, locationId: null, pageSize: 100 },
    stockItems: { enabled: false, search: "", active: "all", pageSize: 100 },
    salesDetail: {
      enabled: false,
      startDate: "2026-12-11",
      endDate: "2026-12-11",
      locationIds: [],
      stockGroupIds: [],
      search: "",
      pageSize: 100,
    },
    singleCapture: { ...NOTHING_SELECTED, ...singleCapture },
  };
}

/** The page path a context was keyed under (the first element of its representation). */
export function contextPage(context: PageReadContext): unknown {
  const representation: unknown = JSON.parse(context.representation);
  return Array.isArray(representation) ? representation[0] : undefined;
}

/** Installs the harness; call from beforeEach and restore mocks after each test. */
export function installPreparationHarness(singleCapture: Partial<SingleCapture>) {
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(preparationActor.companyId);
  const transport = vi.fn<typeof fetch>();
  installOfflineBackgroundTransport(transport);
  vi.spyOn(preparationSelections, "loadOfflinePreparationSelections").mockReturnValue(selectionWith(singleCapture));
  const pageReadContext = vi
    .spyOn(pageSnapshots, "pageReadContext")
    .mockImplementation((input, init, company, pagePath = "/") =>
      company
        ? {
            actor: preparationActor,
            company,
            version: 1,
            url: String(input),
            representation: JSON.stringify([pagePath, String(input), []]),
            requestedAt: 0,
            signal: init?.signal ?? undefined,
          }
        : null
    );
  const publish = vi.spyOn(pageSnapshots, "savePageResponsesAtomically").mockResolvedValue(true);
  vi.spyOn(pageSnapshots, "readPageResponse").mockResolvedValue(null);
  vi.spyOn(pageSnapshots, "discardPageResponse").mockResolvedValue(undefined);
  return { transport, publish, pageReadContext };
}

/** A JSON response as the server sends it. */
export function jsonResponse(body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export type PreparationHarness = ReturnType<typeof installPreparationHarness>;
