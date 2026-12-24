/** Preparing the chosen Daybook, stock, inventory and sales detail pages for offline use, and reading them back. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareSelectedDaybookPages, readPreparedDaybookSelection } from "@/lib/offline/prepareSelectedDaybookPages";
import {
  prepareSelectedInventoryPages,
  readPreparedInventorySelection,
} from "@/lib/offline/prepareSelectedInventoryPages";
import {
  prepareSelectedSalesDetailPages,
  readPreparedSalesDetailSelection,
} from "@/lib/offline/prepareSelectedSalesDetailPages";
import {
  prepareSelectedStockItemPages,
  readPreparedStockItemSelection,
} from "@/lib/offline/prepareSelectedStockItemPages";
import { saveOfflinePreparationSelections } from "@/lib/offline/offlinePreparationSelections";
import * as background from "@/lib/offline/offlineBackgroundTransport";
import {
  offlineReadHeaders,
  verifiedOfflineWorkspace,
  type OfflinePreparationWorld,
} from "./offline/offlinePreparationWorld";

const actor = { companyId: 7, userId: "actor-a" };
const other = { companyId: 8, userId: "actor-a" };
const revision = "a".repeat(64);
const days = { startDate: "2026-12-01", endDate: "2026-12-11" };
let world: OfflinePreparationWorld;

function choose(enabled: boolean, as = actor) {
  saveOfflinePreparationSelections(
    as,
    { enabled, ...days, sort: "desc", hideHistoricalOtw: true, pageSize: 100 },
    { enabled, locationId: 4, pageSize: 100 },
    { enabled, search: "cot", active: "true", pageSize: 100 },
    { enabled, ...days, locationIds: [3, 2], stockGroupIds: [6], search: "tee", pageSize: 25 }
  );
}

const list = (total: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    page: index + 1,
    limit: 100,
    pageSize: 100,
    total,
    totalPages: count,
    revision,
    items: [{ id: index }],
    data: [{ id: index }],
  }));
const salesPages = (total: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    page: index + 1,
    limit: 25,
    total,
    totalPages: count,
    truncated: false,
    rows: [{ id: index }],
  }));

const common = { companyId: 7, complete: true, revision };
const cases = [
  {
    name: "Daybook",
    prepare: prepareSelectedDaybookPages,
    read: readPreparedDaybookSelection,
    body: { ...common, basisVersion: "offline-daybook-pages-v1", pages: list(150, 2) },
    broken: { pages: [{ ...list(150, 2)[0], page: 2 }] },
    pages: 2,
    asked: /^\/api\/daybook.*hideHistoricalOtw=1/,
    invalid: "OFFLINE_DAYBOOK_CAPTURE_INVALID",
    http: "OFFLINE_DAYBOOK_PREP_HTTP_503",
  },
  {
    name: "Inventory",
    prepare: prepareSelectedInventoryPages,
    read: readPreparedInventorySelection,
    body: { ...common, basisVersion: "offline-inventory-pages-v1", pages: list(150, 2) },
    broken: { pages: [{ ...list(150, 2)[0], revision: "other" }] },
    pages: 2,
    asked: /locationId=4/,
    invalid: "OFFLINE_INVENTORY_CAPTURE_INVALID",
    http: "OFFLINE_PREP_HTTP_503",
  },
  {
    name: "Stock items",
    prepare: prepareSelectedStockItemPages,
    read: readPreparedStockItemSelection,
    body: { ...common, basisVersion: "offline-stock-items-pages-v1", pages: list(150, 2) },
    broken: { pages: [] },
    pages: 2,
    asked: /active=true.*search=cot/,
    invalid: "OFFLINE_STOCK_ITEMS_CAPTURE_INVALID",
    http: "OFFLINE_STOCK_ITEMS_PREP_HTTP_503",
  },
  {
    name: "Sales detail",
    prepare: prepareSelectedSalesDetailPages,
    read: readPreparedSalesDetailSelection,
    body: {
      ...common,
      basisVersion: "offline-sales-detail-pages-v1",
      stockInPages: salesPages(30, 2),
      stockOutPages: salesPages(60, 3),
      base: { title: "Sales" },
    },
    broken: { stockOutPages: salesPages(600, 3) },
    pages: 6,
    asked: /locationIds=2%2C3.*search=tee/,
    invalid: "OFFLINE_SALES_DETAIL_CAPTURE_INVALID",
    http: "OFFLINE_SALES_DETAIL_PREP_HTTP_503",
  },
];

const answer = (body: object) => new Response(JSON.stringify(body), { headers: offlineReadHeaders(actor) });

describe.each(cases)(
  "$name pages prepared for offline use",
  ({ prepare, read, body, broken, pages, asked, invalid, http }) => {
    beforeEach(async () => {
      world = await verifiedOfflineWorkspace(actor);
      choose(true);
    });

    it("saves every page in one generation and reads the whole selection back", async () => {
      world.transport.mockImplementation(async () => answer(body));
      expect(await read(actor)).toBeNull();
      await expect(prepare(actor)).resolves.toEqual({ state: "complete", pages, revision });
      expect(String(world.transport.mock.calls[0][0])).toMatch(asked);
      expect(world.publications()).toBe(1);
      await expect(read(actor)).resolves.toEqual({ state: "complete", pages, revision });
      // Losing one saved page means the selection is no longer complete.
      const last = [...world.store.offlineReadSnapshots.rows.keys()].filter((key) => key.startsWith("page:v1:")).at(-1);
      world.store.offlineReadSnapshots.rows.delete(String(last));
      expect(await read(actor)).toBeNull();
    });

    it("saves nothing when the answer is incomplete or refused", async () => {
      world.transport.mockImplementation(async () => answer({ ...body, ...broken }));
      await expect(prepare(actor)).rejects.toThrow(invalid);
      world.transport.mockImplementation(async () => new Response("{}", { status: 503 }));
      await expect(prepare(actor)).rejects.toThrow(http);
      expect(world.publications()).toBe(0);
    });

    it("does nothing until it is chosen, and only for the open company", async () => {
      choose(false);
      await expect(prepare(actor)).resolves.toEqual({ state: "skipped", pages: 0 });
      expect(await read(actor)).toBeNull();
      choose(true, other);
      await expect(prepare(other)).rejects.toThrow("OFFLINE_PREP_SCOPE_CHANGED");
      expect(await read(other)).toBeNull();
      choose(true);
      vi.spyOn(background, "getOfflineBackgroundTransport").mockReturnValueOnce(null);
      await expect(prepare(actor)).rejects.toThrow("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
      expect(world.transport).not.toHaveBeenCalled();
    });
  }
);
