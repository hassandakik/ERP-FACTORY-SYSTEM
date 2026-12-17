/**
 * Phase 2 browser page snapshots. Reuses the existing passphrase-protected
 * grant and Dexie store, with a separate hashed representation namespace.
 * Only successful server-authorized JSON GETs are captured; no offline writes.
 */
import { db, type OfflineReadSnapshot } from "../db";
import { assertCompanyReadSnapshot, type CompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineReadGrant, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import {
  getVerifiedOfflineReadScope,
  isColdStartReadOnly,
  unlockedVault,
  verificationVersion,
  wipeColdStartAccess,
} from "./saveVerifiedOfflineReadBatch";
import { OFFLINE_VAULT_SCHEME, openOfflineVaultBody, sealOfflineVaultBody } from "./secureSnapshotVault";
import { sanitizeOfflineSnapshotBody } from "./sanitizeOfflineSnapshot";
import { API_PATH_PREFIX } from "@/lib/api/offlineEndpoints";
import { offlineError } from "./offlineError";

const PREFIX = "page:v1:";
const MAX_BODY = 2 * 1024 * 1024;
const MAX_ENCRYPTED_BYTES = 48 * 1024 * 1024;
const MAX_ENTRIES = 300;
const MAX_URL = 4096;
const MAX_HEADERS = 8192;
const REPLAY_HEADERS = [
  "content-type",
  "x-total-count",
  "x-total-pages",
  "x-page-size",
  "x-page",
  "x-has-more",
  "x-erp-offline-dataset-revision",
  "content-language",
];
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

function current(context: PageReadContext): boolean {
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
      !url.pathname.startsWith(API_PATH_PREFIX) ||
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

async function pageKey(context: PageReadContext): Promise<string> {
  const bytes = new TextEncoder().encode(
    JSON.stringify([context.actor.companyId, context.actor.userId, context.representation])
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return PREFIX + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function containsSecret(value: unknown): boolean {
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

async function readBoundedBody(response: Response): Promise<string | null> {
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

async function matchingGrant(context: PageReadContext) {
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

export interface AtomicPageResponse {
  context: PageReadContext;
  response: Response;
}

function mixedGeneration(entries: readonly AtomicPageResponse[], first: PageReadContext) {
  return entries.some(
    ({ context }) =>
      context.actor.companyId !== first.actor.companyId ||
      context.actor.userId !== first.actor.userId ||
      context.version !== first.version ||
      context.company.companyId !== first.company.companyId
  );
}

function acceptablePageResponse(context: PageReadContext, response: Response) {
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

function publishableBody(parsed: unknown) {
  return !(
    !parsed ||
    typeof parsed !== "object" ||
    containsSecret(parsed) ||
    ("offline" in parsed && parsed.offline === true)
  );
}

function replayHeaders(response: Response) {
  const headers: Record<string, string> = {};
  for (const name of REPLAY_HEADERS) {
    const value = response.headers.get(name);
    if (value !== null) headers[name] = value;
  }
  return headers;
}

/** Oldest or expired pages to drop so the actor's page cache stays in budget. */
function pagesToEvict(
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

/** Seal and publish a coherent generation in one IndexedDB transaction. No
 * page from the candidate becomes visible unless every page is accepted. */
export async function savePageResponsesAtomically(entries: readonly AtomicPageResponse[]): Promise<boolean> {
  if (entries.length < 1 || entries.length > MAX_ENTRIES) return false;
  const first = entries[0].context;
  try {
    if (mixedGeneration(entries, first)) return false;
    const state = await matchingGrant(first);
    if (!state) return false;
    const rowsToPublish: OfflineReadSnapshot[] = [];
    const candidateRevisions = new Map<string, string | null>();
    for (const { context, response } of entries) {
      if (!acceptablePageResponse(context, response)) return false;
      const rawBody = await readBoundedBody(response);
      if (!rawBody) return false;
      const body = sanitizeOfflineSnapshotBody(context.url, rawBody, context.company.companyId ?? undefined);
      const parsed: unknown = JSON.parse(body);
      if (!publishableBody(parsed)) return false;
      const key = await pageKey(context);
      if (
        rowsToPublish.some((row) => row.key === key) ||
        context.requestedAt < state.grant.preparedAt ||
        state.grant.expiresAt <= Date.now()
      )
        return false;
      const row: OfflineReadSnapshot = {
        ...context.actor,
        key,
        url: key,
        body: "",
        cachedAt: context.requestedAt,
        expiresAt: state.grant.expiresAt,
      };
      const headers = replayHeaders(response);
      candidateRevisions.set(key, headers["x-erp-offline-dataset-revision"] ?? null);
      row.body = await sealOfflineVaultBody(
        JSON.stringify({ body, headers, representation: context.representation }),
        state.vault.vault,
        row
      );
      rowsToPublish.push(row);
    }
    if (entries.some(({ context }) => !current(context)) || unlockedVault !== state.vault) return false;

    // A bounded multi-page preparation is published with one authoritative
    // dataset revision. Do not let a later ordinary page read replace just
    // one member of that generation and leave a mixed dataset behind.
    const expectedBodies = new Map<string, string | null>();
    let protectsRevision = false;
    for (const row of rowsToPublish) {
      const existing = await db.offlineReadSnapshots.get(row.key);
      expectedBodies.set(row.key, existing?.body ?? null);
      if (!existing) continue;
      const envelope = JSON.parse(await openOfflineVaultBody(existing.body, state.vault.vault, existing)) as {
        headers?: Record<string, string>;
      };
      const existingRevision = envelope.headers?.["x-erp-offline-dataset-revision"];
      if (!existingRevision) continue;
      protectsRevision = true;
      if (entries.length === 1 && candidateRevisions.get(row.key) !== existingRevision) return false;
    }
    if (protectsRevision && entries.length > 1) {
      const revisions = new Set(candidateRevisions.values());
      if (revisions.size !== 1 || !revisions.values().next().value) return false;
    }

    return await publishPageGeneration(entries, state, rowsToPublish, expectedBodies);
  } catch {
    return false; /* Offline storage must never fail a live business read. */
  } finally {
    for (const { response } of entries) if (!response.bodyUsed) void response.body?.cancel().catch(() => undefined);
  }
}

/** Best effort single-representation capture for ordinary live reads. */
export async function savePageResponse(context: PageReadContext, response: Response): Promise<boolean> {
  return savePageResponsesAtomically([{ context, response }]);
}

export async function readPageResponse(context: PageReadContext): Promise<Response | null> {
  try {
    const state = await matchingGrant(context);
    if (!state) return null;
    const key = await pageKey(context);
    const row = await db.offlineReadSnapshots.get(key);
    const now = Date.now();
    if (
      !row ||
      row.key !== key ||
      row.url !== key ||
      row.companyId !== context.actor.companyId ||
      row.userId !== context.actor.userId ||
      row.cachedAt > now ||
      row.expiresAt <= now ||
      row.expiresAt > state.grant.expiresAt
    )
      return null;
    const envelope = JSON.parse(await openOfflineVaultBody(row.body, state.vault.vault, row)) as {
      body: string;
      headers: Record<string, string>;
    };
    const final = await matchingGrant(context);
    if (
      !final ||
      final.vault !== state.vault ||
      final.grant.preparedAt !== state.grant.preparedAt ||
      final.grant.expiresAt !== state.grant.expiresAt ||
      typeof envelope.body !== "string"
    )
      return null;
    const headers = new Headers();
    for (const name of REPLAY_HEADERS)
      if (typeof envelope.headers?.[name] === "string") headers.set(name, envelope.headers[name]);
    headers.set("Content-Type", "application/json");
    headers.set("X-ERP-Offline-Snapshot", "1");
    headers.set("X-ERP-Offline-Cached-At", String(row.cachedAt));
    headers.set("X-ERP-Offline-Read-Only", "1");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("erp:offline-page-served", { detail: { cachedAt: row.cachedAt } }));
    }
    return new Response(envelope.body, { status: 200, headers });
  } catch {
    return null;
  }
}

/** A live refusal is never hidden; discard the corresponding stored result. */
export async function discardPageResponse(context: PageReadContext, permissionDenied = false): Promise<void> {
  try {
    const key = await pageKey(context);
    const previous = await db.offlineReadSnapshots.get(key);
    if (!previous) return;
    if (permissionDenied) {
      // A formerly accessible business response is now refused. The user's
      // other prepared views may share the revoked permission; discard this
      // company's grant and cold-start ticket as well as the page snapshots.
      await wipeColdStartAccess(context.actor.userId, context.actor.companyId);
    } else {
      await db.offlineReadSnapshots.delete(key);
    }
  } catch {
    /* best effort */
  }
}

/** Phase 3: only sealed, unexpired, same-actor representations may become
 * candidates for a reviewed background refresh. The catalog independently
 * validates every URL and header before any request is made. */
export async function listOfflineRefreshRecipes(context: PageReadContext, limit = 24): Promise<unknown[]> {
  try {
    const state = await matchingGrant(context);
    if (!state || !mayCapturePage(context)) return [];
    const rows = await db.offlineReadSnapshots
      .where("[companyId+userId]")
      .equals([context.actor.companyId, context.actor.userId])
      .filter(
        (row) =>
          row.key.startsWith(PREFIX) &&
          row.expiresAt > Date.now() &&
          row.expiresAt <= state.grant.expiresAt &&
          row.cachedAt <= Date.now()
      )
      .toArray();
    rows.sort((a, b) => b.cachedAt - a.cachedAt);
    const result: unknown[] = [];
    for (const row of rows.slice(0, limit)) {
      if (!current(context) || unlockedVault !== state.vault) return [];
      try {
        const data = JSON.parse(await openOfflineVaultBody(row.body, state.vault.vault, row)) as {
          representation?: string;
        };
        if (typeof data.representation !== "string") continue;
        const key = await pageKey({ ...context, representation: data.representation });
        if (key === row.key && row.url === key) result.push(JSON.parse(data.representation));
      } catch {
        /* Older or invalid rows cannot authorize a network request. */
      }
    }
    return result;
  } catch {
    return [];
  }
}

async function publishPageGeneration(
  entries: readonly AtomicPageResponse[],
  state: NonNullable<Awaited<ReturnType<typeof matchingGrant>>>,
  rowsToPublish: OfflineReadSnapshot[],
  expectedBodies: Map<string, string | null>
) {
  const first = entries[0].context;
  let saved = false;
  await db.transaction("rw", db.offlineReadSnapshots, db.offlineReadGrants, async () => {
    const latest = await getOfflineReadGrant(first.actor);
    if (
      entries.some(({ context }) => !current(context)) ||
      unlockedVault !== state.vault ||
      latest?.vaultSalt !== state.grant.vaultSalt ||
      latest?.preparedAt !== state.grant.preparedAt ||
      latest?.expiresAt !== state.grant.expiresAt
    )
      return;
    // Transactionally cap each actor's page cache. The original prepared
    // datasets are never evicted by this independent namespace.
    const existingRows = await db.offlineReadSnapshots
      .where("[companyId+userId]")
      .equals([first.actor.companyId, first.actor.userId])
      .filter((r) => r.key.startsWith(PREFIX))
      .toArray();
    const keys = new Set(rowsToPublish.map((row) => row.key));
    // Compare-and-swap the protected keys so a concurrent publisher cannot
    // be overwritten using a stale preflight decision.
    for (const key of keys) {
      const currentRow = existingRows.find((row) => row.key === key);
      if ((currentRow?.body ?? null) !== expectedBodies.get(key)) return;
    }
    if (
      existingRows.some(
        (existing) =>
          keys.has(existing.key) &&
          existing.cachedAt > (rowsToPublish.find((row) => row.key === existing.key)?.cachedAt ?? 0)
      )
    )
      return;
    const remove = pagesToEvict(existingRows, keys, rowsToPublish, first.requestedAt);
    await db.offlineReadSnapshots.bulkDelete(remove);
    await db.offlineReadSnapshots.bulkPut(rowsToPublish);
    saved = true;
  });
  return saved;
}
