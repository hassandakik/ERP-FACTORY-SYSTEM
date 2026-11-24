// Extracted from ./readMicrocache.ts: the read microcache itself (cached
// entries, in-flight fills, write invalidation and the Express middleware).
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { isRealtimeTelemetryWrite } from "../../../shared/realtimeInvalidation";
import type { ReadMicrocacheInvalidation } from "./readMicrocacheCoordinator";
import {
  EMPTY_STATS,
  PAGINATION_HEADER_PATTERN,
  getReadTtlMs,
  isCacheableRead,
  isNonInvalidatingWrite,
  isReadOnlyPost,
  type PendingRead,
  type ReadMicrocacheEntry,
  type ReadMicrocacheOptions,
  type ReadMicrocacheStats,
  type ReplayableHeaders,
} from "./readMicrocacheReadLocationIds";
import {
  buildReadMicrocacheKey,
  buildReadScope,
  buildWriteInvalidation,
  entryMatchesInvalidation,
  etagMatches,
  makeEtag,
} from "./buildReadMicrocacheKey";

function isReplayableHeader(name: string): boolean {
  const normalized = name.toLowerCase();
  return normalized === "access-control-expose-headers" || PAGINATION_HEADER_PATTERN.test(normalized);
}

function captureReplayableHeaders(res: import("express").Response): ReplayableHeaders {
  const rawHeaders = res.getHeaders?.();
  if (!rawHeaders || typeof rawHeaders !== "object") return {};

  const headers: ReplayableHeaders = {};
  for (const [name, value] of Object.entries(rawHeaders)) {
    if (!isReplayableHeader(name) || value === undefined) continue;
    headers[name] = Array.isArray(value) ? value.map(String) : String(value);
  }
  return headers;
}

function replayHeaders(res: import("express").Response, headers: ReplayableHeaders): void {
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader?.(name, value);
  }
}

function setCacheHeaders(res: import("express").Response, entry: ReadMicrocacheEntry, state: string): void {
  res.setHeader?.("Cache-Control", "private, no-cache, must-revalidate");
  res.setHeader?.("ETag", entry.etag);
  res.setHeader?.("Vary", "Cookie, Accept-Encoding, X-Client-Date, X-Factory-Catalog-Language");
  res.setHeader?.("X-ERP-Read-Cache", state);
}

function isWriteRequest(req: Request, method: string): boolean {
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && !isReadOnlyPost(req);
}

function skipsWriteInvalidation(req: Request, method: string): boolean {
  return (
    isNonInvalidatingWrite(req) || isRealtimeTelemetryWrite(method, req.originalUrl || req.url) || !req.session?.userId
  );
}

export class ReadMicrocacheStore {
  private readonly options: ReadMicrocacheOptions;
  private readonly overrideTtlMs: number | undefined;
  private readonly maxEntries: number;
  private readonly maxBodyBytes: number;
  private readonly maxCacheBytes: number;
  private readonly now: () => number;
  private readonly cache = new Map<string, ReadMicrocacheEntry>();
  private readonly inFlight = new Map<string, PendingRead>();
  private cachedBytes = 0;
  private writeGeneration = 0;
  private readonly counters = { ...EMPTY_STATS };

  constructor(options: ReadMicrocacheOptions) {
    this.options = options;
    this.overrideTtlMs = options.ttlMs;
    this.maxEntries = options.maxEntries ?? 128;
    this.maxBodyBytes = options.maxBodyBytes ?? 5_000_000;
    this.maxCacheBytes = options.maxCacheBytes ?? 64_000_000;
    this.now = options.now ?? Date.now;
  }

  stats(): ReadMicrocacheStats {
    const { counters } = this;
    this.pruneExpired(this.now());
    return {
      entries: this.cache.size,
      bytes: this.cachedBytes,
      hits: counters.hits,
      misses: counters.misses,
      coalesced: counters.coalesced,
      revalidated: counters.revalidated,
      stores: counters.stores,
      evictions: counters.evictions,
      invalidations: counters.invalidations,
      targetedInvalidations: counters.targetedInvalidations,
      blanketInvalidations: counters.blanketInvalidations,
      invalidatedEntries: counters.invalidatedEntries,
    };
  }

  private deleteEntry(key: string): void {
    const entry = this.cache.get(key);
    if (!entry) return;
    this.cachedBytes -= entry.sizeBytes;
    this.cache.delete(key);
  }

  invalidateCache(invalidation?: ReadMicrocacheInvalidation): void {
    this.writeGeneration += 1;
    this.counters.invalidations += 1;

    const hasScope = Boolean(
      invalidation?.companyIds?.length || invalidation?.topics?.length || invalidation?.locationIds?.length
    );
    let removed = 0;

    if (!hasScope) {
      removed = this.cache.size;
      this.cache.clear();
      this.cachedBytes = 0;
      this.counters.blanketInvalidations += 1;
    } else {
      this.counters.targetedInvalidations += 1;
      for (const [key, entry] of this.cache) {
        if (!entryMatchesInvalidation(entry, invalidation!)) continue;
        this.deleteEntry(key);
        removed += 1;
      }
    }

    this.counters.invalidatedEntries += removed;

    // Any write may race a read that began before the mutation committed. Drop
    // all in-flight fill candidates even when stored entries can be invalidated
    // more narrowly; this keeps stale responses from being inserted afterward.
    for (const pending of this.inFlight.values()) pending.resolve(null);
    this.inFlight.clear();
  }

  clearForWrite(): void {
    this.invalidateCache();
  }

  private pruneExpired(currentTime: number): void {
    for (const [key, entry] of this.cache) {
      if (entry.expiresAt <= currentTime) this.deleteEntry(key);
    }
  }

  private trimCache(): void {
    while (this.cache.size > this.maxEntries || this.cachedBytes > this.maxCacheBytes) {
      const oldestKey = this.cache.keys().next().value as string | undefined;
      if (!oldestKey) break;
      this.deleteEntry(oldestKey);
      this.counters.evictions += 1;
    }
  }

  private publishInvalidation(invalidation: ReadMicrocacheInvalidation): void {
    this.invalidateCache(invalidation);
    void this.options.publishInvalidation?.(invalidation);
  }

  private sendEntry(req: Request, res: Response, entry: ReadMicrocacheEntry, state: "HIT" | "COALESCED"): void {
    replayHeaders(res, entry.headers);
    setCacheHeaders(res, entry, state);
    if (etagMatches(req.headers["if-none-match"], entry.etag)) {
      this.counters.revalidated += 1;
      res.setHeader?.("X-ERP-Read-Cache", "REVALIDATED");
      res.status(304).end();
      return;
    }

    if (state === "HIT") this.counters.hits += 1;
    else this.counters.coalesced += 1;
    res.status(entry.statusCode).type(entry.contentType).send(entry.body);
  }

  // A successful write invalidates once it finishes; a write whose connection
  // closes first invalidates anyway.
  private invalidateAfterWrite(req: Request, res: Response): void {
    const invalidation = buildWriteInvalidation(req);
    let finalized = false;
    res.once?.("finish", () => {
      if (finalized) return;
      finalized = true;
      if (res.statusCode >= 200 && res.statusCode < 300) this.publishInvalidation(invalidation);
    });
    res.once?.("close", () => {
      if (finalized) return;
      finalized = true;
      this.publishInvalidation(invalidation);
    });
  }

  private bypassesCache(req: Request): boolean {
    if (!isCacheableRead(req)) return true;
    if (this.options.cacheEnabled && !this.options.cacheEnabled()) return true;
    return req.headers["x-bypass-request-storm-guard"] !== undefined || req.query?.__refresh === "1";
  }

  // Answers from a fresh cached entry, or from an identical read already in
  // flight in the current write generation. Returns true when it took the request.
  private serveCachedOrCoalesced(
    req: Request,
    res: Response,
    next: NextFunction,
    key: string,
    currentTime: number
  ): boolean {
    const cached = this.cache.get(key);

    if (cached && cached.expiresAt > currentTime) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      this.sendEntry(req, res, cached, "HIT");
      return true;
    }
    if (cached) this.deleteEntry(key);

    const pending = this.inFlight.get(key);
    if (pending && pending.generation === this.writeGeneration) {
      void pending.promise.then(
        (entry) => {
          if (entry && entry.expiresAt > this.now() && pending.generation === this.writeGeneration) {
            this.sendEntry(req, res, entry, "COALESCED");
            return;
          }
          next();
        },
        () => next()
      );
      return true;
    }
    return false;
  }

  private storeEntry(key: string, entry: ReadMicrocacheEntry): void {
    this.pruneExpired(this.now());
    const previous = this.cache.get(key);
    if (previous) this.cachedBytes -= previous.sizeBytes;
    this.cache.set(key, entry);
    this.cachedBytes += entry.sizeBytes;
    this.counters.stores += 1;
    this.trimCache();
  }

  // Caches a successful JSON body produced in the same write generation the
  // read started in. Bodies that do not serialize or are too large are not cached.
  private cacheJsonResponse(
    req: Request,
    res: Response,
    key: string,
    body: unknown,
    generationAtStart: number
  ): ReadMicrocacheEntry | null {
    if (!(res.statusCode >= 200 && res.statusCode < 300 && generationAtStart === this.writeGeneration)) return null;

    let entry: ReadMicrocacheEntry | null = null;
    try {
      const serialized = JSON.stringify(body);
      if (serialized === undefined) return entry;
      const sizeBytes = Buffer.byteLength(serialized, "utf8");
      if (sizeBytes > this.maxBodyBytes) return entry;
      const ttlMs = this.overrideTtlMs ?? getReadTtlMs(req) ?? 1_000;
      entry = {
        expiresAt: this.now() + ttlMs,
        statusCode: res.statusCode,
        body: serialized,
        contentType: "application/json",
        etag: makeEtag(serialized),
        sizeBytes,
        headers: captureReplayableHeaders(res),
        scope: buildReadScope(req),
      };
      this.storeEntry(key, entry);
      setCacheHeaders(res, entry, "MISS");
    } catch {
      // Non-serializable responses continue normally and are not cached.
    }
    return entry;
  }

  // Registers this read as the in-flight fill for its key and caches its JSON
  // response; reads coalesced onto it receive the entry (or null) when it settles.
  private fillOnMiss(req: Request, res: Response, key: string): void {
    this.counters.misses += 1;
    const generationAtStart = this.writeGeneration;
    let resolvePending!: (entry: ReadMicrocacheEntry | null) => void;
    const pendingPromise = new Promise<ReadMicrocacheEntry | null>((resolve) => {
      resolvePending = resolve;
    });
    const currentPending: PendingRead = {
      generation: generationAtStart,
      promise: pendingPromise,
      resolve: resolvePending,
    };
    this.inFlight.set(key, currentPending);

    let settled = false;
    const settle = (entry: ReadMicrocacheEntry | null) => {
      if (settled) return;
      settled = true;
      if (this.inFlight.get(key) === currentPending) this.inFlight.delete(key);
      resolvePending(entry);
    };

    res.setHeader?.("X-ERP-Read-Cache", "MISS");
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const entry = this.cacheJsonResponse(req, res, key, body, generationAtStart);

      settle(entry);
      if (entry && etagMatches(req.headers["if-none-match"], entry.etag)) {
        this.counters.revalidated += 1;
        res.setHeader?.("X-ERP-Read-Cache", "REVALIDATED");
        res.status(304).end();
        return res;
      }
      return originalJson(body);
    }) as typeof res.json;

    const settleWithoutEntry = () => settle(null);
    res.once?.("finish", settleWithoutEntry);
    res.once?.("close", settleWithoutEntry);
  }

  readonly middleware: RequestHandler = (req, res, next) => {
    const method = req.method.toUpperCase();

    if (isWriteRequest(req, method)) {
      if (skipsWriteInvalidation(req, method)) return next();
      this.invalidateAfterWrite(req, res);
      return next();
    }

    if (this.bypassesCache(req)) return next();

    const currentTime = this.now();
    const key = buildReadMicrocacheKey(req);
    if (this.serveCachedOrCoalesced(req, res, next, key, currentTime)) return;

    this.fillOnMiss(req, res, key);
    return next();
  };
}
