import type { QueryClient } from "@tanstack/react-query";
import { sessionKeys } from "./queryKeys";

/**
 * GET /api/bootstrap: what the app shell reads before the first page asks for
 * its own data, in one response (server/routes/auth/bootstrapRoutes.ts). Each part
 * is the exact body its own endpoint returns.
 */
export interface AppBootstrap {
  user: unknown;
  companies: unknown;
  languagePreference: unknown;
  userPreferences: unknown;
  christmasMode: unknown;
  companyId: number | null;
  /** The session's company revision, as GET /api/auth/session-company reports it (newer servers). */
  companyRevision?: string | null;
  company: unknown;
  companySettings: unknown;
  erpPages: unknown;
}

export type AppBootstrapOutcome =
  | { kind: "loaded"; bootstrap: AppBootstrap }
  /** A confirmed 401: the visitor is signed out. */
  | { kind: "signed-out" }
  /** Any other answer (no company yet, older server, error): use the individual endpoints. */
  | { kind: "unavailable" };

function isBootstrap(value: unknown): value is AppBootstrap {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AppBootstrap>;
  return Boolean(candidate.user) && Array.isArray(candidate.companies) && "erpPages" in candidate;
}

export async function fetchAppBootstrap(signal?: AbortSignal): Promise<AppBootstrapOutcome> {
  const response = await fetch(sessionKeys.bootstrap()[0], { credentials: "include", cache: "no-store", signal });
  if (response.status === 401) return { kind: "signed-out" };
  if (!response.ok || !(response.headers.get("content-type") ?? "").includes("application/json")) {
    return { kind: "unavailable" };
  }
  const body: unknown = await response.json().catch(() => null);
  return isBootstrap(body) ? { kind: "loaded", bootstrap: body } : { kind: "unavailable" };
}

/**
 * Put every part of the bootstrap under the query key its screens already
 * read, so they find fresh data and do not request it again. The user itself
 * is the result of the query that loaded the bootstrap, so it is not set here.
 */
export function seedBootstrapQueries(client: QueryClient, bootstrap: AppBootstrap): void {
  rememberBootstrapSessionCompany(bootstrap);
  client.setQueryData(sessionKeys.userCompanies(), bootstrap.companies);
  client.setQueryData(sessionKeys.languagePreference(), bootstrap.languagePreference);
  client.setQueryData(sessionKeys.userPreferences(), bootstrap.userPreferences);
  client.setQueryData(sessionKeys.christmasMode(), bootstrap.christmasMode);
  const companyId = bootstrap.companyId;
  if (companyId == null) return;
  if (bootstrap.company) client.setQueryData(sessionKeys.company(companyId), bootstrap.company);
  client.setQueryData(sessionKeys.companySettings(companyId), bootstrap.companySettings);
  client.setQueryData(sessionKeys.erpPages(companyId), bootstrap.erpPages);
}

/**
 * The session company the bootstrap reported, for the start-up company
 * synchronisation only (CompanyContext), so it does not ask
 * GET /api/auth/session-company again a moment later. It is read once and
 * only while fresh; any later check of the session (another tab's switch,
 * resume, retry) still asks the server.
 */
const BOOTSTRAP_SESSION_COMPANY_MAX_AGE_MS = 10_000;
let bootstrapSessionCompany: { companyId: number; companyRevision: string; at: number } | null = null;

function rememberBootstrapSessionCompany(bootstrap: AppBootstrap): void {
  const { companyId, companyRevision } = bootstrap;
  bootstrapSessionCompany =
    Number.isInteger(companyId) && (companyId ?? 0) > 0 && typeof companyRevision === "string" && companyRevision
      ? { companyId: companyId as number, companyRevision, at: Date.now() }
      : null;
}

export function takeBootstrapSessionCompany(): { companyId: number; companyRevision: string } | null {
  const remembered = bootstrapSessionCompany;
  bootstrapSessionCompany = null;
  if (!remembered || Date.now() - remembered.at > BOOTSTRAP_SESSION_COMPANY_MAX_AGE_MS) return null;
  return { companyId: remembered.companyId, companyRevision: remembered.companyRevision };
}
