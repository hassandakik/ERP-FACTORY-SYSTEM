/**
 * Full offline mode (Phase E): the factory screens a PC may use offline. Each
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
]);

export interface FactoryOfflineMatch {
  route: FactoryOfflineRoute;
  params: Record<string, string>;
}

function compile(path: string): { pattern: RegExp; names: string[] } {
  const names: string[] = [];
  const source = path
    .split("/")
    .map((segment) => {
      if (!segment.startsWith(":")) return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      names.push(segment.slice(1));
      return "([^/]+)";
    })
    .join("/");
  return { pattern: new RegExp(`^${source}$`), names };
}

const COMPILED = FACTORY_OFFLINE_ROUTES.map((entry) => ({ entry, ...compile(entry.path) }));

/** The offline factory route this request is, or null. */
export function matchFactoryOfflineRoute(method: string, path: string): FactoryOfflineMatch | null {
  const verb = method.toUpperCase();
  for (const { entry, pattern, names } of COMPILED) {
    if (entry.method !== verb) continue;
    const found = pattern.exec(path);
    if (!found) continue;
    return {
      route: entry,
      params: Object.fromEntries(names.map((name, i) => [name, decodeURIComponent(found[i + 1])])),
    };
  }
  return null;
}
