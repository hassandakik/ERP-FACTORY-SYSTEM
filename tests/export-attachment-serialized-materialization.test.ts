/**
 * Providers that need a complete multipart Buffer (Green API WhatsApp) read a
 * file-backed scheduled export through withSerializedExportAttachmentBuffer:
 * in-memory attachments go straight through, file-backed ones are checked and
 * read one at a time in arrival order, and a failed send does not block the
 * queue.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withSerializedExportAttachmentBuffer } from "../server/helpers/exportAttachmentSource";

const originalBridgeDir = process.env.EXPORT_BRIDGE_TEMP_DIR;
let bridgeDir: string;

function bridgeFile(content: string) {
  const filePath = path.join(bridgeDir, `${Date.now()}-${randomUUID()}.attachment`);
  fs.writeFileSync(filePath, content);
  return { filePath, sizeBytes: Buffer.byteLength(content) };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  bridgeDir = fs.mkdtempSync(path.join(os.tmpdir(), "erp-serialized-bridge-"));
  process.env.EXPORT_BRIDGE_TEMP_DIR = bridgeDir;
});

afterEach(() => {
  if (originalBridgeDir === undefined) delete process.env.EXPORT_BRIDGE_TEMP_DIR;
  else process.env.EXPORT_BRIDGE_TEMP_DIR = originalBridgeDir;
  fs.rmSync(bridgeDir, { recursive: true, force: true });
});

describe("serialized export attachment materialization", () => {
  it("reads file-backed attachments one at a time, in order, while buffers pass straight through", async () => {
    const events: string[] = [];
    const firstGate = deferred();
    const first = withSerializedExportAttachmentBuffer(bridgeFile("first"), async (buffer) => {
      events.push(`start ${buffer.toString()}`);
      await firstGate.promise;
      events.push(`end ${buffer.toString()}`);
      return buffer.toString();
    });
    const second = withSerializedExportAttachmentBuffer(bridgeFile("second"), async (buffer) => {
      events.push(`start ${buffer.toString()}`);
      return buffer.toString();
    });
    // An in-memory POS or invoice attachment is not queued behind the export.
    const inMemory = await withSerializedExportAttachmentBuffer(Buffer.from("receipt"), async (buffer) => {
      events.push("receipt");
      return buffer.toString();
    });
    expect(inMemory).toBe("receipt");
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The second file waits for the first, which is still sending.
    expect([...events].sort()).toEqual(["receipt", "start first"]);

    firstGate.resolve();
    await expect(Promise.all([first, second])).resolves.toEqual(["first", "second"]);
    expect(events.filter((event) => event !== "receipt")).toEqual(["start first", "end first", "start second"]);
  });

  it("keeps the queue moving after a failed send and refuses a file whose size changed", async () => {
    const failed = withSerializedExportAttachmentBuffer(bridgeFile("boom"), async () => {
      throw new Error("provider down");
    });
    const next = withSerializedExportAttachmentBuffer(bridgeFile("next"), async (buffer) => buffer.toString());
    await expect(failed).rejects.toThrow("provider down");
    await expect(next).resolves.toBe("next");

    const changed = bridgeFile("short");
    fs.writeFileSync(changed.filePath, "much longer now");
    let ran = false;
    await expect(
      withSerializedExportAttachmentBuffer(changed, async () => {
        ran = true;
      })
    ).rejects.toThrow(/size changed unexpectedly/);
    expect(ran).toBe(false);
  });
});
