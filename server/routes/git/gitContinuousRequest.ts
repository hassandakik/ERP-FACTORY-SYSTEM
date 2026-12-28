/** How a continuous (cursor) request for the GIT container list is read. */
import type { Request } from "express";

export function continuousChunkSize(req: Request): number {
  const parsed = Number.parseInt(String(req.query.limit ?? req.query.pageSize ?? "50"), 10);
  return Math.min(100, Number.isFinite(parsed) && parsed > 0 ? parsed : 50);
}

export function continuousQueryIdentity(req: Request): Array<[string, string | string[]]> {
  const ignored = new Set(["continuous", "cursor", "page", "offset"]);
  return Object.entries(req.query)
    .filter(([key, value]) => !ignored.has(key) && value !== undefined)
    .map(([key, value]) => {
      const normalized = Array.isArray(value)
        ? value.map(String).sort((left, right) => left.localeCompare(right))
        : String(value);
      return [key, normalized] as [string, string | string[]];
    })
    .sort(([left], [right]) => left.localeCompare(right));
}

export function continuousMode(req: Request) {
  return req.query.continuous === "1" || typeof req.query.cursor === "string";
}
