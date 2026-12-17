/**
 * A verified, unlocked offline workspace for preparation tests, built from the
 * real modules instead of module mocks:
 *   - the company read scope is activated for the actor's company,
 *   - the offline read scope is verified and the passphrase vault is created
 *     and unlocked by a real `saveVerifiedOfflineReadBatch`,
 *   - the exact preparation selections are saved through
 *     `saveOfflinePreparationSelections` (validated, in localStorage); pass
 *     `null` to start with no saved selections,
 *   - the live transport is installed with `installOfflineBackgroundTransport`.
 * Storage is the in-memory IndexedDB of ./memoryOfflineDb.
 *
 * `page(url, pagePath)` reads back what preparation published under the exact
 * normal-route representation (decrypted by the real `readPageResponse`), and
 * `publications()` counts the atomic page generations that were committed.
 */
import { vi } from "vitest";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  captureCompanyReadSnapshot,
} from "@/lib/companyCacheScope";
import { installOfflineBackgroundTransport } from "@/lib/offline/offlineBackgroundTransport";
import { pageReadContext, readPageResponse } from "@/lib/offline/offlinePageSnapshots";
import {
  saveOfflinePreparationSelections,
  type OfflinePreparationSelections,
} from "@/lib/offline/offlinePreparationSelections";
import {
  activateVerifiedOfflineReadScope,
  saveVerifiedOfflineReadBatch,
} from "@/lib/offline/saveVerifiedOfflineReadBatch";
import type { OfflineReadActor } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { installMemoryOfflineDb, type MemoryOfflineDb } from "./memoryOfflineDb";

export type SingleCaptureSelection = OfflinePreparationSelections["singleCapture"];

export const NO_SINGLE_CAPTURES: SingleCaptureSelection = {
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

const PASSPHRASE = "offline-preparation-world-passphrase";
const PAGE_KEY_PREFIX = "page:v1:";

export interface OfflinePreparationWorld {
  store: MemoryOfflineDb;
  /** The live transport the preparation calls (installed as the background transport). */
  transport: ReturnType<typeof vi.fn<typeof fetch>>;
  /** The decrypted JSON published under this exact normal route and page, or null. */
  page: (url: string, pagePath: string) => Promise<unknown>;
  /** How many atomic page generations were committed so far. */
  publications: () => number;
}

/** The response headers the server sends on an authorized offline read for `actor`. */
export function offlineReadHeaders(actor: OfflineReadActor): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-ERP-Offline-Read-Scope": `${actor.companyId}:${encodeURIComponent(actor.userId)}`,
  };
}

export async function verifiedOfflineWorkspace(
  actor: OfflineReadActor,
  singleCapture: Partial<SingleCaptureSelection> | null = {}
): Promise<OfflinePreparationWorld> {
  const store = installMemoryOfflineDb();
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(actor.companyId);
  activateVerifiedOfflineReadScope(actor);
  await saveVerifiedOfflineReadBatch(
    { ...actor, snapshots: [{ url: "/api/inventory", body: JSON.stringify({ data: [] }) }], total: 1 },
    PASSPHRASE
  );
  localStorage.clear();
  if (singleCapture) {
    saveOfflinePreparationSelections(
      actor,
      {
        enabled: false,
        startDate: "2026-12-01",
        endDate: "2026-12-01",
        sort: "desc",
        hideHistoricalOtw: false,
        pageSize: 100,
      },
      undefined,
      undefined,
      undefined,
      { ...NO_SINGLE_CAPTURES, ...singleCapture }
    );
  }
  const transport = vi.fn<typeof fetch>();
  installOfflineBackgroundTransport(transport);

  return {
    store,
    transport,
    page: async (url, pagePath) => {
      const context = pageReadContext(url, undefined, captureCompanyReadSnapshot(), pagePath);
      if (!context) throw new Error(`no verified read context for ${url}`);
      const response = await readPageResponse(context);
      return response ? response.json() : null;
    },
    publications: () =>
      store.offlineReadSnapshots.bulkPuts.filter((rows) => rows.every((row) => row.key.startsWith(PAGE_KEY_PREFIX)))
        .length,
  };
}
