/**
 * Phase 2 browser page snapshots. Reuses the existing passphrase-protected
 * grant and Dexie store, with a separate hashed representation namespace.
 * Only successful server-authorized JSON GETs are captured; no offline writes.
 */
import { type OfflineReadSnapshot } from "../db";
import { assertCompanyReadSnapshot, type CompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineReadGrant, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import {
  getVerifiedOfflineReadScope,
  isColdStartReadOnly,
  unlockedVault,
  verificationVersion,
} from "./saveVerifiedOfflineReadBatch";
import { OFFLINE_VAULT_SCHEME } from "./secureSnapshotVault";
import { API_PATH_PREFIX } from "@/lib/api/offlineEndpoints";
import { offlineError } from "./offlineError";

export const PREFIX = "page:v1:";
const MAX_ENCRYPTED_BYTES = 48 * 1024 * 1024;
export const MAX_ENTRIES = 300;
const MAX_URL = 4096;
const MAX_HEADERS = 8192;
export interface PageReadContext {
  actor: OfflineReadActor;
  company: CompanyReadSnapshot;
  version: number;
  url: string;
  representation: string;
  requestedAt: number;
  signal?: AbortSignal;
}

export function current(context: PageReadContext): boolean {
  try {
    assertCompanyReadSnapshot(context.company);
    const actor = getVerifiedOfflineReadScope();
    return (
      !context.signal?.aborted &&
      verificationVersion === context.version &&
      actor?.companyId === context.actor.companyId &&
      actor.userId === context.actor.userId
    );
  } catch {
    return false;
  }
}

/** Same-origin only. Keep every query parameter, request page and header
 * variant distinct; a different date/filter must never show another result. */
export function pageReadContext(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  company: CompanyReadSnapshot | null,
  pagePath = window.location.pathname
): PageReadContext | null {
  const actor = getVerifiedOfflineReadScope();
  if (!actor || !company || company.companyId !== actor.companyId || company.transitioning) return null;
  try {
    const request = input instanceof Request ? input : null;
    const url = new URL(request?.url ?? String(input), window.location.origin);
    if (!validPageUrl(url)) return null;
    const representation = pageRepresentation(init, request, pagePath, url);
    if (representation === null) return null;
    return {
      actor,
      company,
      version: verificationVersion,
      url: url.pathname + url.search,
      representation,
      requestedAt: Date.now(),
      signal: requestSignal(init, request),
    };
  } catch {
    return null;
  }
}

export function mayCapturePage(context: PageReadContext): boolean {
  return (
    current(context) &&
    !isColdStartReadOnly() &&
    unlockedVault?.companyId === context.actor.companyId &&
    unlockedVault.userId === context.actor.userId
  );
}

export async function pageKey(context: PageReadContext): Promise<string> {
  const bytes = new TextEncoder().encode(
    JSON.stringify([context.actor.companyId, context.actor.userId, context.representation])
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return PREFIX + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function matchingGrant(context: PageReadContext) {
  const vault = unlockedVault;
  if (!current(context) || !vault || !sameVaultActor(vault, context.actor)) return null;
  const grant = await getOfflineReadGrant(context.actor);
  if (!current(context) || unlockedVault !== vault || !grant || !grantIsLive(grant, vault.vault.salt)) return null;
  return { grant, vault };
}

export interface AtomicPageResponse {
  context: PageReadContext;
  response: Response;
}

export function mixedGeneration(entries: readonly AtomicPageResponse[], first: PageReadContext) {
  return entries.some(
    ({ context }) =>
      context.actor.companyId !== first.actor.companyId ||
      context.actor.userId !== first.actor.userId ||
      context.version !== first.version ||
      context.company.companyId !== first.company.companyId
  );
}

export function acceptablePageResponse(context: PageReadContext, response: Response) {
  return !(
    !mayCapturePage(context) ||
    response.status !== 200 ||
    response.redirected ||
    response.headers.get("X-ERP-Offline-Read-Scope") !==
      `${context.actor.companyId}:${encodeURIComponent(context.actor.userId)}` ||
    response.headers.has("X-ERP-Offline-Snapshot") ||
    !response.headers.get("content-type")?.toLowerCase().includes("application/json") ||
    response.headers.has("content-disposition")
  );
}

/** Oldest or expired pages to drop so the actor's page cache stays in budget. */
export function pagesToEvict(
  existingRows: readonly OfflineReadSnapshot[],
  keys: ReadonlySet<string>,
  rowsToPublish: readonly OfflineReadSnapshot[],
  requestedAt: number
): string[] {
  const candidates = existingRows.filter((r) => !keys.has(r.key)).sort((a, b) => a.cachedAt - b.cachedAt);
  let bytes =
    rowsToPublish.reduce((sum, row) => sum + row.body.length * 2, 0) +
    candidates.reduce((sum, r) => sum + r.body.length * 2, 0);
  const remove: string[] = [];
  let count = candidates.length + rowsToPublish.length;
  for (const candidate of candidates) {
    if (candidate.expiresAt > requestedAt && count <= MAX_ENTRIES && bytes <= MAX_ENCRYPTED_BYTES) continue;
    remove.push(candidate.key);
    count--;
    bytes -= candidate.body.length * 2;
  }
  if (count > MAX_ENTRIES || bytes > MAX_ENCRYPTED_BYTES) throw offlineError("OFFLINE_PAGE_GENERATION_EXCEEDS_BUDGET");
  return remove;
}

function validPageUrl(url: URL) {
  return !(
    url.origin !== window.location.origin ||
    !url.pathname.startsWith(API_PATH_PREFIX) ||
    url.username ||
    url.password ||
    url.hash ||
    url.pathname.includes("%") ||
    url.pathname.length + url.search.length > MAX_URL
  );
}

function pageRepresentation(init: RequestInit | undefined, request: Request | null, pagePath: string, url: URL) {
  const headers = new Headers(init?.headers ?? request?.headers);
  if (headers.has("authorization") || headers.has("range") || headers.has("x-csrf-token")) return null;
  // Include all explicit representation-affecting headers rather than
  // guessing which query/page fields a business report depends on.
  const variants: [string, string][] = [];
  headers.forEach((value, name) => {
    if (name !== "x-realtime-client-id" && name !== "x-erp-offline-read" && name !== "x-request-id")
      variants.push([name, value]);
  });
  const representation = JSON.stringify([pagePath, url.pathname + url.search, variants]);
  if (representation.length > MAX_HEADERS) return null;
  return representation;
}

function sameVaultActor(vault: NonNullable<typeof unlockedVault>, actor: OfflineReadActor) {
  return vault.companyId === actor.companyId && vault.userId === actor.userId;
}

function grantIsLive(grant: NonNullable<Awaited<ReturnType<typeof getOfflineReadGrant>>>, salt: string) {
  return (
    grant.status === "ready" &&
    grant.protection === OFFLINE_VAULT_SCHEME &&
    grant.vaultSalt === salt &&
    !(grant.expiresAt <= Date.now())
  );
}

function requestSignal(init: RequestInit | undefined, request: Request | null) {
  return init?.signal ?? request?.signal ?? undefined;
}
