import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { auditDigest, canonicalAuditChunks } from "../server/services/intercompany/cutoverAuditJson";
import { assertCutoverAuditCapacity, checkpointCutoverAudit, withCutoverAuditRequest } from "../server/services/intercompany/cutoverAuditResources";

const MiB = 1024 * 1024;
const memory = (limit: number, available: number, rss = 380) =>
  ({ limit: limit * MiB, available: available * MiB, rss: rss * MiB });
const sufficient = () => memory(2048, 1400);

function originalCanonical(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(originalCanonical).join(",") + "]";
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + originalCanonical(record[key])).join(",") + "}";
  }
  throw new Error("Unsupported manifest value");
}

describe("full historical audit resource controls", () => {
  it("preserves the exact previous digest and streams bounded chunks for realistic evidence", () => {
    const rows = Array.from({ length: 97689 }, (_, i) => ({
      id: i + 1, description: "مخزون 😀 " + i, amount: "-124.01", at: new Date("2026-12-07T00:00:00Z"),
    }));
    const data = { schemaVersion: "properties-cutover-audit-v6", rows, nested: { b: [1, 2], a: null } };
    const expected = originalCanonical(data);
    expect(auditDigest(data)).toBe(createHash("sha256").update(expected).digest("hex"));
    const chunks = [...canonicalAuditChunks(data)];
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length < 66000)).toBe(true);
    expect(chunks.join("")).toBe(expected);
    expect(() => auditDigest({ invalid: undefined })).toThrow("Unsupported manifest value");
    expect(auditDigest("😀".repeat(70000))).toBe(createHash("sha256").update(originalCanonical("😀".repeat(70000))).digest("hex"));
  });

  it("rejects 512 MiB before reading any records and rejects insufficient free memory", async () => {
    let called = false;
    await expect(withCutoverAuditRequest(new AbortController().signal, async () => { called = true; }, () => memory(512, 140)))
      .rejects.toMatchObject({ status: 503, code: "CUTOVER_AUDIT_MEMORY" });
    expect(called).toBe(false);
    expect(() => assertCutoverAuditCapacity(memory(2048, 450), "start")).toThrow();
    expect(() => assertCutoverAuditCapacity(memory(1024, 1000, 900), "collect")).toThrow();
    expect(() => assertCutoverAuditCapacity(sufficient(), "start")).not.toThrow();
  });

  it("holds admission until a disconnected operation actually exits and recovers after cancellation", async () => {
    const abort = new AbortController();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const first = withCutoverAuditRequest(abort.signal, async () => { await gate; checkpointCutoverAudit(); }, sufficient);
    abort.abort();
    try {
      await expect(withCutoverAuditRequest(new AbortController().signal, async () => 2, sufficient))
        .rejects.toMatchObject({ status: 429, code: "CUTOVER_AUDIT_BUSY" });
    } finally {
      release();
    }
    await expect(first).rejects.toMatchObject({ code: "CUTOVER_AUDIT_CANCELLED" });
    await expect(withCutoverAuditRequest(new AbortController().signal, async () => 2, sufficient)).resolves.toBe(2);
  });

  it("stops a read when memory drops below its collection reserve", async () => {
    let available = 1400;
    await expect(withCutoverAuditRequest(new AbortController().signal, async () => {
      available = 100;
      checkpointCutoverAudit();
    }, () => memory(2048, available))).rejects.toMatchObject({ code: "CUTOVER_AUDIT_MEMORY" });
    expect(() => checkpointCutoverAudit()).not.toThrow();
    await expect(withCutoverAuditRequest(new AbortController().signal, async () => 3, sufficient)).resolves.toBe(3);
  });
});
