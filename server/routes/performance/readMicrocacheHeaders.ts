// Extracted from ./readMicrocache.ts
import {
  PAGINATION_HEADER_PATTERN,
  type ReadMicrocacheEntry,
  type ReplayableHeaders,
} from "./readMicrocacheReadLocationIds";

function isReplayableHeader(name: string): boolean {
  const normalized = name.toLowerCase();
  return normalized === "access-control-expose-headers" || PAGINATION_HEADER_PATTERN.test(normalized);
}

export function captureReplayableHeaders(res: import("express").Response): ReplayableHeaders {
  const rawHeaders = res.getHeaders?.();
  if (!rawHeaders || typeof rawHeaders !== "object") return {};

  const headers: ReplayableHeaders = {};
  for (const [name, value] of Object.entries(rawHeaders)) {
    if (!isReplayableHeader(name) || value === undefined) continue;
    headers[name] = Array.isArray(value) ? value.map(String) : String(value);
  }
  return headers;
}

export function replayHeaders(res: import("express").Response, headers: ReplayableHeaders): void {
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader?.(name, value);
  }
}

export function setCacheHeaders(res: import("express").Response, entry: ReadMicrocacheEntry, state: string): void {
  res.setHeader?.("Cache-Control", "private, no-cache, must-revalidate");
  res.setHeader?.("ETag", entry.etag);
  res.setHeader?.("Vary", "Cookie, Accept-Encoding, X-Client-Date, X-Factory-Catalog-Language");
  res.setHeader?.("X-ERP-Read-Cache", state);
}
