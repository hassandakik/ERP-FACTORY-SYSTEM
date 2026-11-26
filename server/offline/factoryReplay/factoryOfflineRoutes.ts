/**
 * Full offline mode (Phase E): the factory screens a PC may use offline (and
 * the ERP stock adjustment routes those screens' production vouchers use). Each
 * request to one of these routes is recorded on the PC with the rows it changed
 * (server/offline/pcLocal/factoryRequestCapture.ts) and replayed in the cloud
 * through the same route (server/edge/phase9FactoryRequestApply.ts). A factory
 * write not listed here stays refused on a PC (423).
 *
 * Owner decision 2026-11-23: the production floor, factory POS and daybook,
 * sales orders and dispatch, workers/payroll/purchasing work offline; setup and
 * messaging screens stay online-only.
 */
export type FactoryOfflineMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export interface FactoryOfflineRoute {
  method: FactoryOfflineMethod;
  /** The route as the server declares it, e.g. "/api/factory/pos/sales/:id". */
  path: string;
  /** The slice that took it offline. */
  slice: string;
}

const route = (slice: string, method: FactoryOfflineMethod, path: string): FactoryOfflineRoute => ({
  slice,
  method,
  path,
});

export const FACTORY_OFFLINE_ROUTES: readonly FactoryOfflineRoute[] = Object.freeze([
  // E1: factory POS and the daybook.
  route("E1", "POST", "/api/factory/pos/sale"),
  route("E1", "PUT", "/api/factory/pos/sales/:id"),
  route("E1", "DELETE", "/api/factory/pos/sales/:id"),
  route("E1", "PUT", "/api/factory/daybook/:entryId"),
  route("E1", "PATCH", "/api/factory/daybook/:entryId/cost-edit"),
  route("E1", "DELETE", "/api/factory/daybook/entry/:id"),
  route("E1", "DELETE", "/api/factory/daybook/entry/:id/void"),
  // E2: raw stock, stock entry and mix batches (the floor's daily work; the
  // company-wide recalculations stay online-only).
  route("E2", "POST", "/api/factory/raw-stock/adjustment"),
  route("E2", "DELETE", "/api/factory/raw-stock/adjustments/:id"),
  route("E2", "DELETE", "/api/factory/raw-stock/batch-source"),
  route("E2", "POST", "/api/factory/raw-stock/deduct-received"),
  route("E2", "POST", "/api/factory/raw-stock/offload"),
  route("E2", "POST", "/api/factory/raw-stock/opening-balance"),
  route("E2", "PATCH", "/api/factory/raw-stock/opening-balance/:id"),
  route("E2", "DELETE", "/api/factory/raw-stock/opening-balance/:id"),
  route("E2", "PATCH", "/api/factory/raw-stock/receipts/:rawStockId"),
  route("E2", "DELETE", "/api/factory/raw-stock/receipts/:rawStockId"),
  route("E2", "POST", "/api/factory/raw-stock/update-cost"),
  route("E2", "POST", "/api/factory/raw-stock/fixed-production-planner/save"),
  route("E2", "POST", "/api/factory/raw-stock/fixed-production-planner/unlock"),
  route("E2", "POST", "/api/factory/stock-entry"),
  route("E2", "POST", "/api/factory/stock-entry/remove"),
  route("E2", "POST", "/api/factory/stock-entry/remove-by-product"),
  route("E2", "POST", "/api/factory/mix-batches"),
  route("E2", "PATCH", "/api/factory/mix-batches/:id"),
  route("E2", "DELETE", "/api/factory/mix-batches/:id"),
  route("E2", "POST", "/api/factory/mix-batches/:id/assign-bales"),
  route("E2", "POST", "/api/factory/mix-batches/:id/finalize"),
  route("E2", "POST", "/api/factory/mix-batches/:id/top-up"),
  route("E2", "POST", "/api/factory/mix-batches/consume"),
  // E3: bales, pressing, sheets and sacks, ground scans, positions and the
  // planner, the product list, and the Consumption / Production / Mixed
  // vouchers (stock adjustments). Imports (file uploads), photo uploads,
  // WhatsApp sending, product merges and the pressing report settings stay
  // online-only.
  route("E3", "POST", "/api/factory/pressing/create-and-print"),
  route("E3", "POST", "/api/factory/pressing/create-multi"),
  route("E3", "POST", "/api/factory/finalize"),
  route("E3", "POST", "/api/factory/finalized-sale-returns/apply"),
  route("E3", "POST", "/api/factory/pressing-machines/activate"),
  route("E3", "POST", "/api/factory/pressing-machines/confirm"),
  route("E3", "POST", "/api/factory/pressing-machines/confirmations/:id/restore"),
  route("E3", "POST", "/api/factory/pressing-machines/confirmations/:id/void"),
  route("E3", "POST", "/api/factory/bales/create-batch"),
  route("E3", "DELETE", "/api/factory/bales/:id"),
  route("E3", "PATCH", "/api/factory/bales/:id/assign-worker"),
  route("E3", "PATCH", "/api/factory/bales/:id/product-name"),
  route("E3", "PATCH", "/api/factory/bales/:id/weight"),
  route("E3", "PATCH", "/api/factory/bales/:id/status"),
  route("E3", "POST", "/api/factory/bales/:id/repack"),
  route("E3", "POST", "/api/factory/bales/:id/return-to-stock"),
  route("E3", "POST", "/api/factory/bales/:id/restore-to-stock"),
  route("E3", "POST", "/api/factory/bales/:id/release-from-loading"),
  route("E3", "PATCH", "/api/factory/bales/bulk-assign-worker"),
  route("E3", "PATCH", "/api/factory/bales/bulk-date"),
  route("E3", "PATCH", "/api/factory/bales/bulk-status"),
  route("E3", "POST", "/api/factory/bales/bulk-update-names"),
  route("E3", "POST", "/api/factory/bales/swap"),
  route("E3", "POST", "/api/factory/bales/relabel/validate"),
  route("E3", "POST", "/api/factory/bales/relabel/apply"),
  route("E3", "POST", "/api/factory/daily-bale-scans"),
  route("E3", "DELETE", "/api/factory/daily-bale-scans/:id"),
  route("E3", "POST", "/api/factory/ground-scan-items"),
  route("E3", "POST", "/api/factory/ground-scan-items/bulk"),
  route("E3", "DELETE", "/api/factory/ground-scan-items/:id"),
  route("E3", "DELETE", "/api/factory/ground-scan-items"),
  route("E3", "POST", "/api/factory/sheets"),
  route("E3", "DELETE", "/api/factory/sheets/:id"),
  route("E3", "POST", "/api/factory/sheets-sacks"),
  route("E3", "PATCH", "/api/factory/sheets-sacks/:id"),
  route("E3", "PATCH", "/api/factory/sheets-sacks/:id/deduct"),
  route("E3", "PATCH", "/api/factory/sheets-sacks/:id/restock"),
  route("E3", "POST", "/api/factory/production-positions"),
  route("E3", "PATCH", "/api/factory/production-positions/:id"),
  route("E3", "POST", "/api/factory/production-planner/:date"),
  route("E3", "POST", "/api/factory/bale-products"),
  route("E3", "PATCH", "/api/factory/bale-products/:id"),
  route("E3", "POST", "/api/factory/bale-products/:id/cascade-update"),
  route("E3", "POST", "/api/factory/bale-products/bulk-toggle-active"),
  route("E3", "POST", "/api/factory/bale-products/bulk-update-prices"),
  route("E3", "POST", "/api/factory/bale-products/bulk-rename-preview"),
  route("E3", "POST", "/api/factory/bale-products/bulk-rename-apply"),
  route("E3", "POST", "/api/stock-adjustments"),
  route("E3", "PUT", "/api/stock-adjustments/:id"),
  route("E3", "PATCH", "/api/vouchers/:id/adjustment"),
]);

export interface FactoryOfflineMatch {
  route: FactoryOfflineRoute;
  params: Record<string, string>;
}

const COMPILED = FACTORY_OFFLINE_ROUTES.map((entry) => ({
  entry,
  segments: entry.path.split("/"),
}));

/** The offline factory route this request is, or null. */
export function matchFactoryOfflineRoute(method: string, path: string): FactoryOfflineMatch | null {
  const verb = method.toUpperCase();
  const parts = path.split("/");
  for (const { entry, segments } of COMPILED) {
    if (entry.method !== verb || segments.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let matched = true;
    for (let i = 0; i < segments.length; i += 1) {
      const segment = segments[i];
      if (segment.startsWith(":")) {
        if (!parts[i]) {
          matched = false;
          break;
        }
        params[segment.slice(1)] = decodeURIComponent(parts[i]);
      } else if (segment !== parts[i]) {
        matched = false;
        break;
      }
    }
    if (matched) return { route: entry, params };
  }
  return null;
}
