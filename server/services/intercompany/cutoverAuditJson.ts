import { createHash } from "node:crypto";

/** Preserve the v6 canonical byte sequence without building the entire JSON string. */
function* canonicalParts(value: unknown): Generator<string> {
  if (value instanceof Date) {
    yield JSON.stringify(value.toISOString());
  } else if (value === null || typeof value === "string" || typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))) {
    yield JSON.stringify(value);
  } else if (Array.isArray(value)) {
    yield "[";
    for (let i = 0; i < value.length; i++) {
      if (i > 0) yield ",";
      // Preserve the original map(...).join(',') semantics, including sparse slots.
      if (i in value) yield* canonicalParts(value[i]);
    }
    yield "]";
  } else if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    yield "{";
    let first = true;
    for (const key of Object.keys(record).sort()) {
      if (!first) yield ",";
      first = false;
      yield JSON.stringify(key) + ":";
      yield* canonicalParts(record[key]);
    }
    yield "}";
  } else {
    throw new Error("Unsupported manifest value");
  }
}

/** Tokens are never split, including UTF-16 surrogate pairs in original descriptions. */
export function* canonicalAuditChunks(value: unknown): Generator<string> {
  let chunk = "";
  for (const part of canonicalParts(value)) {
    chunk += part;
    if (chunk.length >= 64 * 1024) {
      yield chunk;
      chunk = "";
    }
  }
  if (chunk) yield chunk;
}

export function canonicalAuditJson(value: unknown): string {
  return [...canonicalAuditChunks(value)].join("");
}

export function auditDigest(value: unknown): string {
  const hash = createHash("sha256");
  for (const chunk of canonicalAuditChunks(value)) hash.update(chunk, "utf8");
  return hash.digest("hex");
}
