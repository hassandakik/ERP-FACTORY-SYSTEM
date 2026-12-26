// Extracted from ./offlinePrep.ts to keep that module under the source-size cap.
import { asRecord, isRecord, toPositiveInteger } from "@shared/typeGuards";
import { type CachedEntity } from "./db";
import { extractArray, type PrepPack } from "./offlinePrepBuildPacksHelpers";
import { API } from "@/lib/api/endpoints";
import { panelsText } from "@/i18n/catalog/panels";
export {
  _inProgress,
  _lastPreparedAt,
  type DatasetSpec,
  type PrepPack,
  type DatasetResult,
  type PrepProgress,
  type CachedItem,
} from "./offlinePrepBuildPacksHelpers";

// ─── Types ────────────────────────────────────────────────────────────────────

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * The identifier to cache an item under.
 *
 * Ids arrive as either a number or a string depending on the endpoint. Anything
 * else means the payload did not carry a usable id, so the caller's fallback is
 * used instead of silently caching under "undefined".
 */
function entityId(value: unknown, fallback: string | number): string | number {
  return typeof value === "string" || typeof value === "number" ? value : fallback;
}

/**
 * Map a payload's items to cache entities keyed by each item's own id.
 *
 * An item that carries no usable id has no stable cache key. Writing all such
 * items under one substitute key would have each overwrite the last, so they
 * are skipped instead.
 */
function entitiesById(data: unknown, companyId: number, prefix = ""): CachedEntity[] {
  return extractArray(data).flatMap((item) => {
    const id = entityId(item.id, "");
    return id === "" ? [] : [toEntity(prefix ? `${prefix}${id}` : id, companyId, item)];
  });
}

function toEntity(id: string | number, companyId: number, data: unknown): CachedEntity {
  return {
    id,
    companyId,
    data: JSON.stringify(data),
    updatedAt: Date.now(),
    fetchedAt: Date.now(),
  };
}

// ─── Data Packs ───────────────────────────────────────────────────────────────

export function buildPacks(): PrepPack[] {
  return [
    {
      id: "shared",
      label: panelsText("panels.sharedUserSettings"),
      datasets: [
        {
          id: "user",
          label: panelsText("panels.currentUser"),
          endpoint: API.auth.me.path,
          tableKey: "users",
          extractItems: (data, cid) => [toEntity(entityId(asRecord(data)?.id, "me"), cid, data)],
        },
        {
          id: "companies",
          label: panelsText("panels.companies"),
          endpoint: "/api/user/companies",
          tableKey: "companies",
          extractItems: (data, _cid) =>
            extractArray(data).flatMap((c) => {
              // Companies are cached under their own id, so a payload without a
              // numeric id has nowhere to go and is dropped rather than cached
              // under a company scope that does not exist.
              const companyId = toPositiveInteger(c.id);
              return companyId === undefined ? [] : [toEntity(companyId, companyId, c)];
            }),
        },
        {
          id: "companySettings",
          label: panelsText("panels.companySettings"),
          endpoint: "/api/company-settings",
          tableKey: "companySettings",
          extractItems: (data, cid) => [toEntity(cid, cid, data)],
        },
        {
          id: "permissions",
          label: panelsText("panels.pagePermissions"),
          endpoint: "/api/my-erp-pages",
          tableKey: "permissions",
          extractItems: (data, cid) => [toEntity(cid, cid, data)],
        },
        {
          id: "exchangeRates",
          label: panelsText("panels.exchangeRates"),
          endpoint: "/api/exchange-rates",
          tableKey: null,
          extractItems: (data, cid) =>
            // Exchange-rate rows without an id still belong in the cache: the
            // page reads them as a list rather than by key.
            extractArray(data).map((r) => toEntity(`er_${entityId(r.id, Math.random())}`, cid, r)),
        },
      ],
    },
    {
      id: "erp",
      label: panelsText("panels.erpAccountsSuppliersStock"),
      datasets: [
        {
          id: "locations",
          label: panelsText("panels.locations"),
          endpoint: API.locations.list.path,
          tableKey: "locations",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "ledgerAccounts",
          label: panelsText("panels.ledgerAccounts"),
          endpoint: API.ledgerAccounts.list.path,
          tableKey: "ledgerAccounts",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "suppliers",
          label: panelsText("panels.erpSuppliers"),
          endpoint: API.suppliers.list.path,
          tableKey: "suppliers",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "customers",
          label: panelsText("panels.customers"),
          endpoint: API.customers.list.path,
          tableKey: "customers",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "stockItems",
          label: panelsText("panels.stockItems2"),
          // Use the lightweight endpoint — only id/code/name/uom/barcode/active needed
          // for offline lookups.  The full 649 KB payload is not required here.
          endpoint: API.stockItems.light.path,
          tableKey: "stockItems",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "inventory",
          label: panelsText("panels.inventoryLevels"),
          endpoint: "/api/inventory",
          tableKey: "inventoryByLocation",
          extractItems: (data, cid) =>
            // Backend returns paginated { data, ... } — handle both flat-array
            // and paginated-object formats for forward/backward compatibility.
            (Array.isArray(data) ? data.filter(isRecord) : extractArray(asRecord(data)?.data ?? [])).map((i) =>
              toEntity(
                `${entityId(i.stockItemId ?? i.stock_item_id, "")}_${entityId(i.locationId ?? i.location_id, "")}`,
                cid,
                i
              )
            ),
        },
      ],
    },
    {
      id: "pos",
      label: panelsText("panels.posDraftsBaleProducts"),
      datasets: [
        {
          id: "posDrafts",
          label: panelsText("panels.posDrafts"),
          endpoint: "/api/pos/drafts",
          tableKey: null,
          extractItems: (data, cid) => entitiesById(data, cid, "pos_draft_"),
        },
        {
          id: "baleProducts",
          label: panelsText("panels.baleProductsErp"),
          endpoint: "/api/bale-products",
          tableKey: null,
          extractItems: (data, cid) => entitiesById(data, cid, "bp_"),
        },
        {
          id: "employees",
          label: panelsText("panels.employees"),
          endpoint: API.employees.list.path,
          tableKey: "employees",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
      ],
    },
    {
      id: "factory",
      label: panelsText("panels.factoryContainersStockBales"),
      datasets: [
        {
          id: "factorySuppliers",
          label: panelsText("panels.factorySuppliers2"),
          endpoint: API.factory.suppliers.path,
          tableKey: "factorySuppliers",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "factoryCategories",
          label: panelsText("panels.factoryCategories"),
          endpoint: API.factory.categories.path,
          tableKey: "factoryCategories",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "factoryBaleProducts",
          label: panelsText("panels.factoryBaleProducts"),
          endpoint: API.factory.baleProducts.path,
          tableKey: "factoryBaleProducts",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "factoryContainers",
          label: panelsText("panels.containers"),
          endpoint: API.factory.containers.path,
          tableKey: "factoryContainers",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "factoryRawStock",
          label: panelsText("panels.rawStockEntries"),
          endpoint: API.factory.rawStock.path,
          tableKey: "factoryRawStock",
          extractItems: (data, cid) => entitiesById(data, cid),
        },
        {
          id: "factorySuppliersWithBalances",
          label: panelsText("panels.supplierBalances"),
          endpoint: "/api/factory/suppliers/with-balances",
          tableKey: null,
          extractItems: (data, cid) => entitiesById(data, cid, "fsb_"),
        },
        {
          id: "factoryDaybook",
          label: panelsText("panels.factoryDaybook2"),
          endpoint: API.factory.daybook.path,
          tableKey: null,
          extractItems: (data, cid) => extractArray(data).map((e) => toEntity(entityId(e.id, Math.random()), cid, e)),
        },
        {
          id: "factoryFxRates",
          label: panelsText("panels.fxRates"),
          endpoint: "/api/factory/fx-rates",
          tableKey: null,
          extractItems: (data, cid) => extractArray(data).map((r) => toEntity(entityId(r.id, Math.random()), cid, r)),
        },
      ],
    },
  ];
}

// ─── Service Worker Check ─────────────────────────────────────────────────────

export async function ensureServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (!reg) {
    await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
    // Give SW time to install
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// ─── Main Preparation Function ────────────────────────────────────────────────

// ─── Per-company single-flight guard ─────────────────────────────────────────
// Prevents a second runOfflinePrep from starting while one is already in
// progress for the same company.  Also tracks the last completed timestamp
// per company so callers can decide whether a fresh run is needed.
