// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listPrinters, printLabelPdf, setPrintMode, validateDualPrinters } from "./zebraPrint";

const SIGNING = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-512" };
/** Every signature QZ received, with the digest it was asked to cover. */
const signatures: Array<{ digest: string; signature: string }> = [];

/** The browser store holding this workstation's signing certificate. */
function credentialStore(credential: unknown) {
  const request = <T>(result: T) => {
    const pending: { result: T; onsuccess?: () => void } = { result };
    queueMicrotask(() => pending.onsuccess?.());
    return pending;
  };
  const database = {
    transaction: () => ({ objectStore: () => ({ get: () => request(credential) }) }),
    close: () => undefined,
  };
  return { open: () => request(database) };
}

function fakeQz() {
  let hash: (message: string) => Promise<string>;
  let signer: (digest: string) => Promise<string>;
  let active = false;
  let certificate: () => Promise<string>;
  const signCall = async (call: string, params: unknown) => {
    const digest = await hash(JSON.stringify({ call, params, timestamp: Date.now() }));
    signatures.push({ digest, signature: await signer(digest) });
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
  return qz;
}
let keys: webcrypto.CryptoKeyPair;
beforeEach(async () => {
  localStorage.clear();
  setPrintMode("QZ_DUAL");
  signatures.length = 0;
  keys = await webcrypto.subtle.generateKey(
    { ...SIGNING, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    false,
    ["sign", "verify"]
  );
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("indexedDB", credentialStore({ id: "pc1", certificate: "trusted-cert", key: keys.privateKey }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as Window & { qz?: unknown }).qz;
});

describe("QZ SHA256-to-RSA signature flow", () => {
  it("signs the actual QZ-style hash and routes two independent PDF jobs with fixed dimensions", async () => {
    const qz = fakeQz();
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
    // Two printer searches and two jobs, each signed with the workstation's own key.
    expect(signatures).toHaveLength(4);
    for (const { digest, signature } of signatures) {
      expect(digest).toMatch(/^[a-f0-9]{64}$/);
      const covered = webcrypto.subtle.verify(
        SIGNING,
        keys.publicKey,
        Buffer.from(signature, "base64"),
        Buffer.from(digest)
      );
      expect(await covered).toBe(true);
    }
  });
});
