// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAllowedQzMessage, listPrinters, printLabelPdf, setPrintMode, validateDualPrinters } from "./zebraPrint";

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

function fakeQz({ discoveryCall = "printers.find", forgeSignature = false } = {}) {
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
        // A forged request: ask for a signature on a digest QZ never hashed.
        if (forgeSignature) await signer("0".repeat(64));
        await signCall(discoveryCall, {});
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

describe("QZ refusals", () => {
  it("refuses stale, unreadable and redirected QZ requests, and accepts a printer given by name", () => {
    const job = { printer: "Zebra", data: "JVBERi0=" };
    const data = [{ type: "pixel", format: "pdf", flavor: "base64", data: job.data }];
    const request = (timestamp: number) =>
      JSON.stringify({ call: "print", params: { printer: "Zebra", data }, timestamp });

    expect(isAllowedQzMessage(request(Date.now()), job)).toBe(true);
    expect(isAllowedQzMessage(request(Date.now() - 121_000), job)).toBe(false);
    expect(isAllowedQzMessage(JSON.stringify({ call: "print", params: { printer: "Zebra", data } }), job)).toBe(false);
    expect(isAllowedQzMessage("{not json", job)).toBe(false);
  });

  it("will not open a signed connection on a PC without its signing certificate", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb(new Map()));
    const { qz } = fakeQz();
    Object.assign(window, { qz });

    await expect(listPrinters()).rejects.toThrow("Set up a trusted workstation signing certificate");
    expect(qz.websocket.connect).not.toHaveBeenCalled();
  });

  it("refuses to hash a request outside discovery and the authorized print", async () => {
    const { qz, signed } = fakeQz({ discoveryCall: "file.write" });
    Object.assign(window, { qz });

    await expect(listPrinters()).rejects.toThrow("QZ request is outside the authorized label print.");
    expect(signed).toHaveLength(0);
  });

  it("refuses to sign a digest it did not authorize", async () => {
    const { qz, signed } = fakeQz({ forgeSignature: true });
    Object.assign(window, { qz });

    await expect(listPrinters()).rejects.toThrow("QZ signature was not authorized.");
    expect(signed).toHaveLength(0);
  });

  it("names an assigned printer that QZ cannot find, or one never configured", async () => {
    Object.assign(window, { qz: fakeQz().qz });

    await expect(validateDualPrinters(["HP", "Office"])).rejects.toThrow("Assigned printer is missing: Office");
    await expect(validateDualPrinters(["HP", ""])).rejects.toThrow("Assigned printer is missing: not configured");
  });
});

describe("QZ deadlines", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.resetModules();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives up on a QZ library that never loads, and tries again next time", async () => {
    const fresh = await import("./zebraPrint");
    const attempt = fresh.listPrinters();
    const refused = expect(attempt).rejects.toThrow("QZ Tray library timed out.");

    await vi.advanceTimersByTimeAsync(8_000);
    await refused;
    expect(document.head.querySelector('script[src*="qz-tray"]')).toBeNull();

    // The failed load is forgotten: a later attempt starts a new one.
    const retry = fresh.listPrinters();
    const refusedAgain = expect(retry).rejects.toThrow("QZ Tray library timed out.");
    await vi.advanceTimersByTimeAsync(8_000);
    await refusedAgain;
  });

  it("gives up on a QZ Tray that never answers the connection", async () => {
    const fresh = await import("./zebraPrint");
    const { qz } = fakeQz();
    qz.websocket.connect.mockImplementation(() => new Promise<void>(() => undefined));
    Object.assign(window, { qz });
    const attempt = fresh.listPrinters();
    const refused = expect(attempt).rejects.toThrow(/Cannot connect to QZ Tray\..*QZ Tray connection timed out\./);

    await vi.advanceTimersByTimeAsync(20_000);
    await refused;
  });
});
