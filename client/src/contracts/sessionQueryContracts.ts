import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { fetchAppBootstrap, seedBootstrapQueries } from "@/lib/appBootstrap";
import { perfMark } from "@/lib/perfMarks";
import { sessionKeys } from "@/lib/queryKeys";
import {
  parseAuthenticatedUser,
  parseSessionCompany,
  parseUserCompanies,
  type AuthenticatedUser,
  type SessionCompanyResponse,
  type UserCompanyAssignment,
} from "./sessionContracts";
import { shellText } from "@/i18n/catalog/shell";

export const authenticatedUserQueryKey = sessionKeys.authenticatedUser();
export const userCompaniesQueryKey = sessionKeys.userCompanies();
export const sessionCompanyQueryKey = ["/api/auth/session-company"] as const;

async function readUnknownJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    const body = await response.text().catch(() => "");
    throw new Error(body || shellText("shell.expectedJsonResponseFrom", { url: response.url }));
  }
  return response.json() as Promise<unknown>;
}

export async function fetchAuthenticatedUser(signal?: AbortSignal): Promise<AuthenticatedUser | null> {
  const response = await fetch(authenticatedUserQueryKey[0], {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(shellText("shell.failedToLoadAuthenticated", { status: response.status }));
  return parseAuthenticatedUser(await readUnknownJson(response));
}

/**
 * The first load of the signed-in user goes through GET /api/bootstrap, which
 * also seeds the companies, preferences, company settings and ERP page access
 * that the shell reads next, so those screens start without their own
 * requests. Later reloads of the user (and any bootstrap that is unavailable,
 * e.g. before a company is chosen) use GET /api/auth/me as before.
 */
export async function loadAuthenticatedUser(
  client: QueryClient,
  signal?: AbortSignal
): Promise<AuthenticatedUser | null> {
  if (client.getQueryData(authenticatedUserQueryKey) === undefined) {
    perfMark("bootstrap-start");
    const outcome = await fetchAppBootstrap(signal);
    perfMark("bootstrap-end", outcome.kind);
    if (outcome.kind === "signed-out") return null;
    if (outcome.kind === "loaded") {
      const user = parseAuthenticatedUser(outcome.bootstrap.user);
      seedBootstrapQueries(client, outcome.bootstrap);
      return user;
    }
  }
  return fetchAuthenticatedUser(signal);
}

export async function fetchUserCompanies(signal?: AbortSignal): Promise<UserCompanyAssignment[]> {
  const response = await fetch(userCompaniesQueryKey[0], {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(shellText("shell.failedToLoadUser", { status: response.status }));
  return parseUserCompanies(await readUnknownJson(response));
}

export async function fetchSessionCompany(signal?: AbortSignal): Promise<SessionCompanyResponse> {
  perfMark("session-company-start");
  const response = await fetch(sessionCompanyQueryKey[0], {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(shellText("shell.failedToLoadSession", { status: response.status }));
  const company = parseSessionCompany(await readUnknownJson(response));
  perfMark("session-company-end");
  return company;
}

export function authenticatedUserQueryOptions() {
  const isLoginRoute =
    typeof window !== "undefined" &&
    (window.location.pathname === "/login" || window.location.pathname.startsWith("/login/"));
  return queryOptions({
    queryKey: authenticatedUserQueryKey,
    queryFn: ({ signal, client }) => loadAuthenticatedUser(client, signal),
    select: (cachedValue) => parseAuthenticatedUser(cachedValue),
    // A confirmed 401 resolves to null above and is not retried. These retries
    // are only for transport/5xx failures so brief server hiccups cannot look
    // like an expired login session.
    retry: 3,
    retryDelay: (attempt) => Math.min(500 * 2 ** attempt, 2_000),
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    // A rolling deployment can outlast the initial retry budget while the
    // browser remains online. Keep probing only while session verification
    // is failing; a successful response (including confirmed 401) stops polling.
    refetchInterval: (query) => (query.state.status === "error" ? 5_000 : false),
    // The login page is public. Avoid starting an authenticated session probe
    // while it is already being displayed; a stale render can otherwise turn
    // the expected 401 into browser error noise.
    enabled: !isLoginRoute,
  });
}

export function userCompaniesQueryOptions() {
  return queryOptions({
    queryKey: userCompaniesQueryKey,
    queryFn: ({ signal }) => fetchUserCompanies(signal),
    select: (cachedValue) => parseUserCompanies(cachedValue),
    retry: 2,
    retryDelay: (attempt) => Math.min(500 * 2 ** attempt, 2_000),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
}
