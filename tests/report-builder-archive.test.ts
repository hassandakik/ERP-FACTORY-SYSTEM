import { describe, it, expect, afterEach } from "vitest";
import { mkdtemp, writeFile, readFile, rm, chmod, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrivateReportStore, parsePrivateReportKey } from "../server/services/reportBuilder/automation-grant/privateReportStore";
import { artifactDigest, XLSX_CONTENT_TYPE } from "../server/services/reportBuilder/automation-grant/generatedArtifact";
import { listReportHistorySchema } from "../shared/reportBuilder/archiveCommands";
const id = "00000000-0000-4000-8000-000000000001",
  run = "00000000-0000-4000-8000-000000000002";
const key = "reports/1/runs/" + run + "/" + id + ".xlsx";
const bytes = Buffer.from("synthetic confidential workbook");
const encryptionKey = Buffer.alloc(32, 7);
const dirs: string[] = [];
async function setup() {
  const root = await mkdtemp(join(tmpdir(), "report-archive-test-"));
  dirs.push(root);
  await chmod(root, 0o700);
  await writeFile(join(root, ".report-builder-volume"), "report-builder-private-v1", { mode: 0o600 });
  return { root, store: await createPrivateReportStore({ root, encryptionKey }) };
}
const input = { companyId: 1, key, bytes, sha256: artifactDigest(bytes), contentType: XLSX_CONTENT_TYPE };
afterEach(async () => {
  for (const path of dirs.splice(0)) await rm(path, { recursive: true, force: true });
});
describe("private report archive", () => {
  it("rejects foreign-company keys, traversal and unexpected suffixes", () => {
    expect(parsePrivateReportKey(1, key)).toEqual({ kind: "generated", artifactId: id, runId: run });
    expect(() => parsePrivateReportKey(2, key)).toThrow();
    expect(() => parsePrivateReportKey(1, "reports/1/../" + id + ".xlsx")).toThrow();
    expect(() => parsePrivateReportKey(1, key + ".tmp")).toThrow();
  });
  it("requires provisioned private volume and a 256-bit key", async () => {
    const { root } = await setup();
    await expect(createPrivateReportStore({ root, encryptionKey: Buffer.alloc(16) })).rejects.toThrow();
    await rm(join(root, ".report-builder-volume"));
    await expect(createPrivateReportStore({ root, encryptionKey })).rejects.toThrow();
  });
  it("stores encrypted bytes and reads exact original bytes", async () => {
    const { root, store } = await setup();
    await store.putNew(input);
    expect((await readFile(join(root, key))).includes(bytes)).toBe(false);
    expect(await store.get({ companyId: 1, key, maxBytes: bytes.length })).toEqual(bytes);
    expect((await store.inspect({ companyId: 1, key }))?.encryptedBytes).toBe(bytes.length + 32);
  });
  it("rejects duplicate writes without altering existing bytes", async () => {
    const { store } = await setup();
    await store.putNew(input);
    const different = Buffer.from("different");
    await expect(store.putNew({ ...input, bytes: different, sha256: artifactDigest(different) })).rejects.toThrow();
    expect(await store.get({ companyId: 1, key, maxBytes: 1024 })).toEqual(bytes);
  });
  it("rejects tampering, wrong encryption key and undersized read limits", async () => {
    const { root, store } = await setup();
    await store.putNew(input);
    await expect(store.get({ companyId: 1, key, maxBytes: 1 })).rejects.toThrow();
    const wrong = await createPrivateReportStore({ root, encryptionKey: Buffer.alloc(32, 8) });
    await expect(wrong.get({ companyId: 1, key, maxBytes: 1024 })).rejects.toThrow();
    const stored = await readFile(join(root, key));
    stored[stored.length - 1] ^= 1;
    await writeFile(join(root, key), stored);
    await expect(store.get({ companyId: 1, key, maxBytes: 1024 })).rejects.toThrow();
  });
  it("blocks symlink substitution and supports idempotent removal", async () => {
    const { root, store } = await setup();
    await store.putNew(input);
    await store.remove({ companyId: 1, key });
    await store.remove({ companyId: 1, key });
    expect(await store.inspect({ companyId: 1, key })).toBeNull();
    await symlink(join(root, ".report-builder-volume"), join(root, key));
    await expect(store.get({ companyId: 1, key, maxBytes: 1024 })).rejects.toThrow();
    await expect(store.remove({ companyId: 1, key })).rejects.toThrow();
  });
  it("rejects raw owner parameters and unbounded history pages", () => {
    expect(listReportHistorySchema.safeParse({ templateId: id, mode: "scheduled", limit: 50 }).success).toBe(true);
    expect(listReportHistorySchema.safeParse({ companyId: 1 }).success).toBe(false);
    expect(listReportHistorySchema.safeParse({ limit: 101 }).success).toBe(false);
  });
});
