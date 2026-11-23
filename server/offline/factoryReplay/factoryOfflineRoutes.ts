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
