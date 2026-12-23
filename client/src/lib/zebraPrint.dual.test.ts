// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listPrinters, printLabelPdf, setPrintMode, validateDualPrinters } from "./zebraPrint";

/** The workstation credential store, in memory: the real module reads it
 * through indexedDB.open → transaction → objectStore.get. */
function fakeIndexedDb(records: Map<string, unknown>) {
  const store = {
    get(key: string) {
      const req: { result?: unknown; onsuccess?: () => void } = {};
      queueMicrotask(() => {
        req.result = records.get(key);
        req.onsuccess?.();
      });
      return req;
    },
  };
  const db = { transaction: () => ({ objectStore: () => store }), createObjectStore: vi.fn(), close: vi.fn() };
  return {
    open() {
      const req: { result: typeof db; onsuccess?: () => void } = { result: db };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  };
}

async function workstationKeys() {
  return webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-512" },
    false,
    ["sign", "verify"]
  );
}

function fakeQz() {
  let hash: (message: string) => Promise<string>;
  let signer: (digest: string) => Promise<string>;
  let active = false;
  let certificate: () => Promise<string>;
  const signed: { digest: string; signature: string }[] = [];
  const signCall = async (call: string, params: unknown) => {
    const digest = await hash(JSON.stringify({ call, params, timestamp: Date.now() }));
    signed.push({ digest, signature: await signer(digest) });
  };
  const config = vi.fn((name: string, options: unknown) => ({ name, options }));
  const qz = {
    api: {
      setSha256Type: (fn: typeof hash) => {
        hash = fn;
      },
    },
    security: {
      setCertificatePromise: (fn: typeof certificate) => {
        certificate = fn;
      },
      setSignatureAlgorithm: vi.fn(),
      setSignaturePromise: (fn: typeof signer) => {
        signer = fn;
      },
    },
    websocket: {
      isActive: () => active,
      connect: vi.fn(async () => {
        expect(await certificate()).toBe("trusted-cert");
        active = true;
      }),
      disconnect: vi.fn(async () => {
        active = false;
      }),
    },
    printers: {
      find: vi.fn(async () => {
        await signCall("printers.find", {});
        return ["HP", "Zebra"];
      }),
    },
    configs: { create: config },
    print: vi.fn(async (cfg: { name: string; options: unknown }, data: unknown) => {
      await signCall("print", { printer: { name: cfg.name }, options: cfg.options, data });
    }),
  };
  return { qz, signed };
}
let keys: Awaited<ReturnType<typeof workstationKeys>>;
beforeEach(async () => {
  localStorage.clear();
  setPrintMode("QZ_DUAL");
  vi.stubGlobal("crypto", webcrypto);
  keys = await workstationKeys();
  const credential = { id: "pc1", certificate: "trusted-cert", key: keys.privateKey };
  vi.stubGlobal("indexedDB", fakeIndexedDb(new Map([["local", credential]])));
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as Window & { qz?: unknown }).qz;
});

describe("QZ SHA256-to-RSA signature flow", () => {
  it("signs the actual QZ-style hash and routes two independent PDF jobs with fixed dimensions", async () => {
    const { qz, signed } = fakeQz();
    Object.assign(window, { qz });
    expect(await listPrinters()).toEqual(["HP", "Zebra"]);
    await validateDualPrinters(["HP", "Zebra"]);
    await printLabelPdf("HP", "A4", "JVBERi0=");
    await printLabelPdf("Zebra", "sticker", "JVBERi0y");
    expect(qz.configs.create).toHaveBeenNthCalledWith(
      1,
      "HP",
      expect.objectContaining({ size: { width: 210, height: 297 }, scaleContent: false })
    );
    expect(qz.configs.create).toHaveBeenNthCalledWith(
      2,
      "Zebra",
      expect.objectContaining({ size: { width: 76.2, height: 50.038 }, scaleContent: false })
    );
    expect(qz.print).toHaveBeenCalledTimes(2);
    expect(signed.length).toBeGreaterThan(0);
    for (const { digest, signature } of signed) {
      expect(digest).toMatch(/^[a-f0-9]{64}$/);
      const valid = await webcrypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        keys.publicKey,
        Buffer.from(signature, "base64"),
        new TextEncoder().encode(digest)
      );
      expect(valid).toBe(true);
    }
  });
});
