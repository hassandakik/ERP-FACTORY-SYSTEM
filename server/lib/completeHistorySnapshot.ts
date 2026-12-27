import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { sharedListSnapshots } from "../services/temporaryServerData";
import { continuousCursorScope, encodeContinuousCursor, decodeContinuousCursor } from "./continuousCursor";
import type { ActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";

export const COMPLETE_HISTORY_ROW_LIMIT = 250_000;
const MAX_BYTES = 64 * 1024 * 1024;
const TOTAL_BYTES = 128 * 1024 * 1024;
const IDLE_MS = 120_000;
const MAX_SNAPSHOTS = 24;
const MAX_CONCURRENT_LOADS = 2;
let activeLoads = 0;

export class HistoryCapacityError extends Error {
  constructor() {
    super(
      "This history exceeds the safe snapshot capacity (250,000 rows or 64 MiB). Narrow the reporting period or use a server-paged report."
    );
  }
}

class HistoryBusyError extends Error {
  constructor() {
    super("Too many histories are being prepared. Retry shortly.");
  }
}

type Entry = { scope: string; companyId: number; items: unknown[]; metadata: unknown; bytes: number; expires: number };
type Token = { id: string };
const entries = new Map<string, Entry>();

export function assertHistoryCapacity(total: number): void {
  if (!Number.isSafeInteger(total) || total < 0 || total > COMPLETE_HISTORY_ROW_LIMIT) throw new HistoryCapacityError();
}

export function completeHistoryRequested(req: Request): boolean {
  return req.query.history === "complete";
}

function prune(now: number): void {
  for (const [id, entry] of entries) if (entry.expires <= now) entries.delete(id);
  let bytes = [...entries.values()].reduce((sum, e) => sum + e.bytes, 0);
  while (entries.size > MAX_SNAPSHOTS || bytes > TOTAL_BYTES) {
    const id = entries.keys().next().value;
    if (id === undefined) break;
    bytes -= entries.get(id)?.bytes ?? 0;
    entries.delete(id);
  }
}

function integer(raw: unknown, fallback: number, max: number): number | null {
  if (raw === undefined) return fallback;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 && n <= max ? n : null;
}

/** Call only after the live route authorization, including permission/field
 * checks, for EVERY page. Identity must include all filters and resolved scope.
 * No transaction or connection is retained between HTTP requests. */
export async function serveCompleteHistory<T>(
  req: Request,
  res: Response,
  context: ActiveCompanyPermissionContext,
  identity: unknown,
  load: () => Promise<{ items: T[]; metadata?: unknown }>
) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.query.historyCompanyId !== String(context.companyId))
    return res.status(409).json({ message: "Selected company changed; reload history." });
  const offset = integer(req.query.historyOffset, 0, COMPLETE_HISTORY_ROW_LIMIT);
  const limit = integer(req.query.historyLimit, 500, 1000);
  const token = req.query.historyToken;
  if (offset === null || limit === null || invalidHistoryPage(offset, limit, token))
    return res.status(400).json({ message: "Invalid history page request." });
  const scope = continuousCursorScope("complete-history", {
    userId: context.userId,
    companyId: context.companyId,
    role: context.role,
    assignedLocationId: context.assignedLocationId,
    posViewOnly: context.posViewOnly,
    path: req.path,
    identity,
  });
  prune(Date.now());
  let entry: Entry;
  let snapshotToken: string;
  if (typeof token === "string") {
    let decoded: Token;
    try {
      decoded = decodeContinuousCursor<Token>(scope, token);
    } catch {
      return res.status(409).json({ message: "History scope changed; reload from the first page." });
    }
    const existing = decoded && typeof decoded.id === "string" ? await findSnapshot(decoded.id) : undefined;
    if (!canResumeSnapshot(existing, scope))
      return res.status(409).json({ message: "History snapshot expired; reload from the first page." });
    entry = existing;
    entry.expires = Date.now() + IDLE_MS;
    entries.delete(decoded.id);
    entries.set(decoded.id, entry);
    snapshotToken = token;
  } else {
    assertLoadSlotAvailable();
    activeLoads++;
    try {
      const result = await load();
      const { frozen, bytes, encoded } = freezeSnapshot(result);
      const id = randomUUID();
      entry = { scope, companyId: context.companyId, ...frozen, bytes, expires: Date.now() + IDLE_MS };
      entries.set(id, entry);
      prune(Date.now());
      await shareSnapshot(id, entry, encoded, limit);
      snapshotToken = encodeContinuousCursor(scope, { id } satisfies Token);
    } finally {
      activeLoads--;
    }
  }
  if (offset > entry.items.length) return res.status(400).json({ message: "History page is out of range." });
  const items = entry.items.slice(offset, offset + limit);
  const nextOffset = offset + items.length;
  res.locals.sqlPaginated = true;
  return res.json({
    companyId: entry.companyId,
    snapshotToken,
    offset,
    total: entry.items.length,
    items,
    nextOffset: nextOffset < entry.items.length ? nextOffset : null,
    metadata: offset === 0 ? entry.metadata : null,
  });
}

function invalidHistoryPage(offset: number, limit: number, token: unknown) {
  return (
    limit < 1 ||
    (token !== undefined && (typeof token !== "string" || token.length > 2048)) ||
    (token === undefined && offset !== 0)
  );
}

export function sendHistoryCapacityError(res: Response, error: unknown): boolean {
  if (error instanceof HistoryBusyError) {
    res.setHeader("Retry-After", "2");
    res.status(429).json({ message: error.message });
    return true;
  }
  if (!(error instanceof HistoryCapacityError)) return false;
  res.status(413).json({ message: error.message });
  return true;
}

/** Stores a snapshot of more than one page for the other servers. */
async function shareSnapshot(id: string, entry: Entry, encoded: string, limit: number): Promise<void> {
  if (entry.items.length <= limit) return;
  const { scope, companyId, bytes } = entry;
  await sharedListSnapshots.save(id, `[${JSON.stringify({ scope, companyId, bytes })},${encoded}]`, IDLE_MS);
}

/** The snapshot in this server's memory, or the copy of the server that loaded it. */
async function findSnapshot(id: string): Promise<Entry | undefined> {
  const local = entries.get(id);
  if (local) {
    if (local.expires > Date.now()) await sharedListSnapshots.extend(id, IDLE_MS);
    return local;
  }
  const json = await sharedListSnapshots.load(id);
  if (json === null) return undefined;
  const [owner, frozen] = JSON.parse(json) as [
    Pick<Entry, "scope" | "companyId" | "bytes">,
    Pick<Entry, "items" | "metadata">,
  ];
  return { ...owner, ...frozen, expires: Date.now() + IDLE_MS };
}

function canResumeSnapshot(existing: Entry | undefined, scope: string): existing is Entry {
  return !!existing && existing.scope === scope && existing.expires > Date.now();
}

function assertLoadSlotAvailable() {
  if (activeLoads >= MAX_CONCURRENT_LOADS) throw new HistoryBusyError();
}

function freezeSnapshot(result: { items: unknown[]; metadata?: unknown }) {
  if (!Array.isArray(result.items)) throw new Error("Invalid complete history source");
  assertHistoryCapacity(result.items.length);
  // Serialize once to determine transport/memory size and freeze Date values.
  const encoded = JSON.stringify({ items: result.items, metadata: result.metadata ?? null });
  const bytes = Buffer.byteLength(encoded, "utf8");
  if (bytes > MAX_BYTES) throw new HistoryCapacityError();
  const frozen = JSON.parse(encoded) as { items: unknown[]; metadata: unknown };
  return { frozen, bytes, encoded };
}
