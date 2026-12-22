import { simulationMethods, type SimulationMethod } from "@shared/customAccessSimulation";

export interface SimulationInput {
  method: SimulationMethod;
  path: string;
  profile: string | undefined;
  explicitCompanyId: number | undefined;
  displayPath: string;
}

function localApiPath(path: string) {
  const [pathname, query = "", ...rest] = path.split("?");
  if (rest.length || !/^\/api(?:\/[A-Za-z0-9_.~-]+)+\/?$/.test(pathname)) return null;
  if (pathname.split("/").some((segment) => segment === "." || segment === "..")) return null;
  return { pathname, query };
}

function validCompanyId(company: string | null) {
  return company === null || (/^\d+$/.test(company) && Number.isSafeInteger(Number(company)) && Number(company) > 0);
}

function simulationQuery(query: string) {
  const params = new URLSearchParams(query);
  if ([...params.keys()].some((key) => !["companyId", "profile"].includes(key) || params.getAll(key).length > 1))
    return null;
  const company = params.get("companyId");
  const profile = params.get("profile");
  if (!validCompanyId(company) || (profile !== null && profile !== "offline-pages")) return null;
  return { profile: profile ?? undefined, explicitCompanyId: company === null ? undefined : Number(company) };
}

/** Concrete local API paths only. No forwarding, arbitrary URL, headers, bodies or record reads. */
export function parseCustomSimulation(method: unknown, path: unknown): SimulationInput | null {
  if (typeof method !== "string" || !simulationMethods.some((value) => value === method)) return null;
  if (typeof path !== "string" || path.length > 300) return null;
  const local = localApiPath(path);
  if (!local) return null;
  const query = simulationQuery(local.query);
  if (!query) return null;
  return { method: method as SimulationMethod, path: local.pathname, ...query, displayPath: path };
}
