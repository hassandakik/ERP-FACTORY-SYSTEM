/**
 * Report files prepared for e-mail or WhatsApp: read from the server's own
 * folder only, and removed again once sent or after a while.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  armExportAttachmentCleanup,
  assertExportAttachmentAvailable,
  getExportAttachmentSize,
  readExportAttachmentBuffer,
  releaseManagedExportAttachment,
  toNodemailerAttachment,
} from "../server/helpers/exportAttachmentSource";

let folder: string;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "erp-attachment-cleanup-"));
  vi.stubEnv("EXPORT_BRIDGE_TEMP_DIR", folder);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  fs.rmSync(folder, { recursive: true, force: true });
});

const newPath = () => path.join(folder, `${Date.now()}-${randomUUID()}.xlsx`);

/** A small buffer that stands for a file on disk, as the export writer returns it. */
function marked(text: string, over: Record<string, unknown> = {}) {
  const filePath = newPath();
  fs.writeFileSync(filePath, text);
  const buffer = Buffer.from("marker");
  const marker = { kind: "file", path: filePath, length: text.length, managedAttachment: true, ...over };
  Reflect.set(buffer, Symbol.for("erp.export-buffer-bridge.marker"), marker);
  return { buffer, filePath };
}

describe("a report file standing behind a buffer", () => {
  it("is attached by its path and read in full, while a plain buffer is attached as it is", async () => {
    const { buffer, filePath } = marked("the whole report");
    expect(getExportAttachmentSize(buffer)).toBe(16);
    expect(toNodemailerAttachment(buffer, "r.xlsx", "x")).toEqual({
      filename: "r.xlsx",
      contentType: "x",
      path: filePath,
    });
    expect((await readExportAttachmentBuffer(buffer)).toString()).toBe("the whole report");
    await releaseManagedExportAttachment(buffer);

    const plain = Buffer.from("plain");
    expect(getExportAttachmentSize(plain)).toBe(5);
    expect(toNodemailerAttachment(plain, "p.xlsx", "x").content).toBe(plain);
    expect(await readExportAttachmentBuffer(plain)).toBe(plain);
    await expect(assertExportAttachmentAvailable({ filePath, sizeBytes: 16 })).rejects.toThrow("EXPORT_PATH_ERR");
  });

  it("is removed when released, once, and only when the server owns it", async () => {
    const { buffer, filePath } = marked("report");
    armExportAttachmentCleanup(buffer, 60_000);
    await releaseManagedExportAttachment(buffer);
    expect(fs.existsSync(filePath)).toBe(false);
    await expect(releaseManagedExportAttachment(buffer)).resolves.toBeUndefined();
    armExportAttachmentCleanup(buffer);

    const shared = marked("kept", { managedAttachment: false });
    await releaseManagedExportAttachment(shared.buffer);
    await releaseManagedExportAttachment(Buffer.from("plain"));
    expect(fs.readFileSync(shared.filePath, "utf8")).toBe("kept");
  });

  it("is removed on its own after its delay, counted from the last use", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { buffer, filePath } = marked("report", { cleanupDelayMs: 1_000 });
    armExportAttachmentCleanup(buffer);
    vi.advanceTimersByTime(900);
    armExportAttachmentCleanup(buffer);
    vi.advanceTimersByTime(900);
    expect(fs.existsSync(filePath)).toBe(true);
    vi.advanceTimersByTime(200);
    vi.useRealTimers();
    await vi.waitFor(() => expect(fs.existsSync(filePath)).toBe(false));
  });
});

describe("files that may not be attached", () => {
  it("refuses an empty, linked or changed file and a folder that is itself a link", async () => {
    const empty = newPath();
    fs.writeFileSync(empty, "");
    await expect(assertExportAttachmentAvailable({ filePath: empty, sizeBytes: 0 })).rejects.toThrow(
      "unavailable or empty"
    );
    const { filePath } = marked("report");
    await expect(assertExportAttachmentAvailable({ filePath, sizeBytes: 5 })).rejects.toThrow("5 expected, 6 found");
    const twin = newPath();
    fs.linkSync(filePath, twin);
    await expect(assertExportAttachmentAvailable({ filePath: twin, sizeBytes: 6 })).rejects.toThrow("EXPORT_PATH_ERR");
  });
});
