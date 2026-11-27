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
export type { FactoryOfflineMethod, FactoryOfflineRoute } from "./factoryOfflineRoute";
import type { FactoryOfflineRoute } from "./factoryOfflineRoute";
import { FACTORY_OFFLINE_FLOOR_ROUTES } from "./factoryOfflineRoutesFloor";
import { FACTORY_OFFLINE_SALES_ROUTES } from "./factoryOfflineRoutesSales";
import { FACTORY_OFFLINE_STAFF_ROUTES } from "./factoryOfflineRoutesStaff";
import { FACTORY_ONLINE_ONLY_ROUTES } from "./factoryOnlineOnlyRoutes";

export const FACTORY_OFFLINE_ROUTES: readonly FactoryOfflineRoute[] = Object.freeze([
  ...FACTORY_OFFLINE_FLOOR_ROUTES,
  ...FACTORY_OFFLINE_SALES_ROUTES,
  ...FACTORY_OFFLINE_STAFF_ROUTES,
]);

export interface FactoryOfflineMatch {
  route: FactoryOfflineRoute;
  params: Record<string, string>;
}

const compile = (entry: { method: string; path: string }) => ({
  method: entry.method,
  segments: entry.path.split("/"),
  statics: entry.path.split("/").filter((segment) => !segment.startsWith(":")).length,
});
const COMPILED = FACTORY_OFFLINE_ROUTES.map((entry) => ({ entry, ...compile(entry), online: false }));
const ONLINE = FACTORY_ONLINE_ONLY_ROUTES.map((entry) => ({ entry: null, ...compile(entry), online: true }));

function paramsOf(segments: readonly string[], parts: readonly string[]): Record<string, string> | null {
  if (segments.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (segment.startsWith(":")) {
      if (!parts[i]) return null;
      params[segment.slice(1)] = decodeURIComponent(parts[i]);
    } else if (segment !== parts[i]) {
      return null;
    }
  }
  return params;
}

/**
 * The offline factory route this request is, or null. The most specific
 * pattern wins (most fixed segments); when that is an online-only route the
 * request is not offline.
 */
export function matchFactoryOfflineRoute(method: string, path: string): FactoryOfflineMatch | null {
  const verb = method.toUpperCase();
  const parts = path.split("/");
  let best: { entry: FactoryOfflineRoute | null; params: Record<string, string>; statics: number } | null = null;
  for (const candidate of [...COMPILED, ...ONLINE]) {
    if (candidate.method !== verb) continue;
    const params = paramsOf(candidate.segments, parts);
    if (!params || (best && best.statics >= candidate.statics)) continue;
    best = { entry: candidate.entry, params, statics: candidate.statics };
  }
  return best?.entry ? { route: best.entry, params: best.params } : null;
}
