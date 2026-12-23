// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listPrinters, printLabelPdf, setPrintMode, validateDualPrinters } from "./zebraPrint";

/** Just enough IndexedDB to hold the one workstation credential. */
function credentialStore(credential: unknown) {
  const request = (result: unknown) => {
    const req: { result: unknown; onsuccess?: () => void } = { result };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  const store = { get: () => request(credential) };
  return { open: () => request({ transaction: () => ({ objectStore: () => store }), close: () => undefined }) };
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
let verifyKey: webcrypto.CryptoKey;
beforeEach(async () => {
  localStorage.clear();
  setPrintMode("QZ_DUAL");
  const algorithm = {
    name: "RSASSA-PKCS1-v1_5",
    hash: "SHA-512",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
  };
  const { privateKey, publicKey } = await webcrypto.subtle.generateKey(algorithm, false, ["sign", "verify"]);
  verifyKey = publicKey;
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("indexedDB", credentialStore({ id: "pc1", certificate: "trusted-cert", key: privateKey }));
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
    expect(signed.length).toBeGreaterThanOrEqual(3);
    for (const { digest, signature } of signed) {
      expect(digest).toMatch(/^[a-f0-9]{64}$/);
      const bytes = Buffer.from(signature, "base64");
      expect(await webcrypto.subtle.verify("RSASSA-PKCS1-v1_5", verifyKey, bytes, Buffer.from(digest))).toBe(true);
    }
  });
});
