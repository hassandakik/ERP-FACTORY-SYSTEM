/**
 * Phase 2 browser page snapshots. Reuses the existing passphrase-protected
 * grant and Dexie store, with a separate hashed representation namespace.
 * Only successful server-authorized JSON GETs are captured; no offline writes.
 */
import { assertCompanyReadSnapshot, type CompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineReadGrant, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import {
    getVerifiedOfflineReadScope,
    isColdStartReadOnly,
    unlockedVault,
    verificationVersion,
} from "./saveVerifiedOfflineReadBatch";
import { OFFLINE_VAULT_SCHEME } from "./secureSnapshotVault";
const MAX_HEADERS = 8192;
export const PREFIX = "page:v1:";
const MAX_BODY = 2 * 1024 * 1024;
const MAX_URL = 4096;
const SECRET_FIELD =
  /^(?:password(?:hash|salt)?|hashedpassword|passwd|secret(?:key)?|token|apikey|accesskey|privatekey|signingkey|accesstoken|refreshtoken|authtoken|csrftoken|sessionid|sessiontoken|authorization|credentials|cookie|setcookie|clientsecret|webhooksecret|encryptionkey|connectionstring|databaseurl|otp|mfasecret|twofactorsecret)$/i;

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
    if (
      url.origin !== window.location.origin ||
      !url.pathname.startsWith("/api/") ||
      url.username ||
      url.password ||
      url.hash ||
      url.pathname.includes("%") ||
      url.pathname.length + url.search.length > MAX_URL
    )
      return null;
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
    return {
      actor,
      company,
      version: verificationVersion,
      url: url.pathname + url.search,
      representation,
      requestedAt: Date.now(),
      signal: init?.signal ?? request?.signal ?? undefined,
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

export function containsSecret(value: unknown): boolean {
  const stack = [value];
  while (stack.length) {
    const next = stack.pop();
    if (!next || typeof next !== "object") continue;
    for (const [key, child] of Object.entries(next)) {
      if (SECRET_FIELD.test(key.replace(/[-_]/g, ""))) return true;
      if (child && typeof child === "object") stack.push(child);
    }
  }
  return false;
}

export async function readBoundedBody(response: Response): Promise<string | null> {
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0,
    body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return body;
  } finally {
    reader.releaseLock();
  }
}

export async function matchingGrant(context: PageReadContext) {
  const vault = unlockedVault;
  if (
    !current(context) ||
    !vault ||
    vault.companyId !== context.actor.companyId ||
    vault.userId !== context.actor.userId
  )
    return null;
  const grant = await getOfflineReadGrant(context.actor);
  if (
    !current(context) ||
    unlockedVault !== vault ||
    !grant ||
    grant.status !== "ready" ||
    grant.protection !== OFFLINE_VAULT_SCHEME ||
    grant.vaultSalt !== vault.vault.salt ||
    grant.expiresAt <= Date.now()
  )
    return null;
  return { grant, vault };
}
