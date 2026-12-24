// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as credentials from "./qzWorkstationCredentials";
import { isAllowedQzMessage, listPrinters, printLabelPdf, setPrintMode, validateDualPrinters } from "./zebraPrint";

const readCredential = vi.spyOn(credentials, "readQzCredential").mockImplementation(async () => ({
  id: "pc1",
  certificate: "trusted-cert",
  key: await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
}));
const sign = vi
  .spyOn(credentials, "signQzMessage")
  .mockImplementation(async (_credential, hash) => "signature:" + hash);

function fakeQz() {
  let hash: (message: string) => Promise<string>;
  let signer: (digest: string) => Promise<string>;
  let active = false;
  let certificate: () => Promise<string>;
  const signCall = async (call: string, params: unknown) =>
    signer(await hash(JSON.stringify({ call, params, timestamp: Date.now() })));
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
beforeEach(() => {
  localStorage.clear();
  setPrintMode("QZ_DUAL");
  vi.stubGlobal("crypto", webcrypto);
  sign.mockClear();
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
    for (const call of sign.mock.calls) expect(call[1]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("refuses to sign a print whose data is not the label that was asked for", async () => {
    const qz = fakeQz();
    const send = qz.print.getMockImplementation();
    qz.print.mockImplementation(async (cfg) => send?.(cfg, [{ type: "raw", format: "plain", data: "^XA" }]));
    Object.assign(window, { qz });
    await expect(printLabelPdf("HP", "A4", "JVBERi0=")).rejects.toThrow("outside the authorized label print");
    expect(sign).not.toHaveBeenCalled();
  });

  it("asks for a certificate when this workstation has none", async () => {
    Object.assign(window, { qz: fakeQz() });
    readCredential.mockResolvedValueOnce(null);
    await expect(listPrinters()).rejects.toThrow("Set up a trusted workstation signing certificate");
  });

  it("names the assigned printer that is missing", async () => {
    Object.assign(window, { qz: fakeQz() });
    await expect(validateDualPrinters(["HP", "Old Zebra"])).rejects.toThrow("Assigned printer is missing: Old Zebra");
    await expect(validateDualPrinters([""])).rejects.toThrow("Assigned printer is missing: not configured");
  });
});

describe("isAllowedQzMessage", () => {
  const job = { printer: "HP", data: "JVBERi0=" };
  const label = { type: "pixel", format: "pdf", flavor: "base64", data: job.data };
  const print = (printer: unknown, data: unknown[] = [label], timestamp = Date.now()) =>
    JSON.stringify({ call: "print", params: { printer, data }, timestamp });

  it("allows only the label being printed, on its own printer", () => {
    expect(isAllowedQzMessage(print("HP"), job)).toBe(true);
    expect(isAllowedQzMessage(print({ name: "HP" }), job)).toBe(true);
    expect(isAllowedQzMessage(print("Zebra"), job)).toBe(false);
    expect(isAllowedQzMessage(print("HP", [label, label]), job)).toBe(false);
    expect(isAllowedQzMessage(print("HP", [{ ...label, data: "other" }]), job)).toBe(false);
    expect(isAllowedQzMessage(print("HP"), null)).toBe(false);
  });

  it("refuses files, network printers, other calls, old requests and unreadable text", () => {
    for (const target of [{ file: "/tmp/x" }, { host: "10.0.0.1" }, { port: 9100 }])
      expect(isAllowedQzMessage(print({ name: "HP", ...target }), job)).toBe(false);
    expect(isAllowedQzMessage(print("HP", [label], Date.now() - 200_000), job)).toBe(false);
    expect(isAllowedQzMessage(JSON.stringify({ call: "printers.find", timestamp: Date.now() }), job)).toBe(false);
    expect(isAllowedQzMessage(JSON.stringify({ call: "file.read", timestamp: Date.now() }), job, true)).toBe(false);
    expect(isAllowedQzMessage("not json", job)).toBe(false);
  });
});
