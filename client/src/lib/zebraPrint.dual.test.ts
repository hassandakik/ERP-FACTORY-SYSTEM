// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isAllowedQzMessage,
  listPrinters,
  printLabelPdf,
  printLabelPdfs,
  printLabelRequests,
  setPrintMode,
  validateDualPrinters,
  preloadQzTray,
  warmDualPrinterConnection,
  setAssignedPrinter,
} from "./zebraPrint";
import { encodeNativeStickerPage, NATIVE_STICKER_DOTS } from "./nativeStickerZpl";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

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
      expect.objectContaining({
        size: { width: 210, height: 297 },
        scaleContent: true,
        rasterize: false,
        orientation: "portrait",
      })
    );
    expect(qz.configs.create).toHaveBeenNthCalledWith(
      2,
      "Zebra",
      expect.objectContaining({
        size: { width: 76.2, height: 50.038 },
        scaleContent: true,
        rasterize: false,
        orientation: "portrait",
      })
    );
    expect(qz.print).toHaveBeenCalledTimes(2);
    expect(signed.length).toBeGreaterThanOrEqual(3);
    for (const { digest, signature } of signed) {
      expect(digest).toMatch(/^[a-f0-9]{64}$/);
      const bytes = Buffer.from(signature, "base64");
      expect(await webcrypto.subtle.verify("RSASSA-PKCS1-v1_5", verifyKey, bytes, Buffer.from(digest))).toBe(true);
    }
  });
  it("reuses recent discovery, keeps the same connection, and refreshes on an explicit scan", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    await validateDualPrinters(["HP", "Zebra"], true);
    await validateDualPrinters(["HP", "Zebra"], true);
    expect(qz.printers.find).toHaveBeenCalledTimes(1);
    expect(qz.websocket.connect).toHaveBeenCalledTimes(1);
    await validateDualPrinters(["HP", "Zebra"]);
    expect(qz.printers.find).toHaveBeenCalledTimes(2);
    await qz.websocket.disconnect();
    await validateDualPrinters(["HP", "Zebra"], true);
    expect(qz.printers.find).toHaveBeenCalledTimes(3);
  });

  it("overlaps signed paper and sticker submissions without losing either authorization", async () => {
    const { qz, signed } = fakeQz();
    Object.assign(window, { qz });
    const originalPrint = qz.print.getMockImplementation();
    if (!originalPrint) throw new Error("expected the fake QZ print implementation");
    let releasePaper!: () => void;
    qz.print
      .mockImplementationOnce(async (config, data) => {
        await new Promise<void>((resolve) => {
          releasePaper = resolve;
        });
        await originalPrint(config, data);
      })
      .mockImplementationOnce(async (config, data) => {
        await originalPrint(config, data);
        throw new Error("sticker failed after submission");
      });
    let finished = false;
    const running = printLabelPdfs([
      { printer: "HP", format: "A4", pdf: "JVBERi0=" },
      { printer: "Zebra", format: "sticker", pdf: "JVBERi0y" },
    ]).then((result) => {
      finished = true;
      return result;
    });
    await vi.waitFor(() => expect(qz.print).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(signed).toHaveLength(1));
    expect(finished).toBe(false);
    releasePaper();
    const result = await running;
    expect(result.map((item) => item.status)).toEqual(["fulfilled", "rejected"]);
    expect(signed).toHaveLength(2);
    for (const { digest, signature } of signed)
      expect(
        await webcrypto.subtle.verify(
          "RSASSA-PKCS1-v1_5",
          verifyKey,
          Buffer.from(signature, "base64"),
          Buffer.from(digest)
        )
      ).toBe(true);
  });
});

describe("QZ label printing refusals", () => {
  it("names an assigned printer that is missing or not configured", async () => {
    Object.assign(window, { qz: fakeQz().qz });
    await expect(validateDualPrinters(["HP", "Gone"])).rejects.toThrow("Assigned printer is missing: Gone");
    await expect(validateDualPrinters([""])).rejects.toThrow("Assigned printer is missing: not configured");
  });

  it("needs the workstation certificate before it contacts a printer", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    vi.stubGlobal("indexedDB", credentialStore(undefined));
    await expect(printLabelPdf("HP", "A4", "JVBERi0=")).rejects.toThrow("Set up a trusted workstation signing");
    expect(qz.websocket.connect).not.toHaveBeenCalled();
  });

  it("signs only a fresh request to print the chosen label on the chosen printer", () => {
    const job = { printer: "HP", data: "JVBERi0=" };
    const item = { type: "pixel", format: "pdf", flavor: "base64", data: job.data };
    const message = (params: object, call = "print", timestamp = Date.now()) =>
      JSON.stringify({ call, params, timestamp });

    expect(isAllowedQzMessage(message({ printer: "HP", data: [item] }), job)).toBe(true);
    expect(isAllowedQzMessage(message({ printer: { name: "HP" }, data: [item] }), job)).toBe(true);

    expect(isAllowedQzMessage(message({ printer: "Other", data: [item] }), job)).toBe(false);
    expect(isAllowedQzMessage(message({ printer: "HP", data: [{ ...item, data: "other" }] }), job)).toBe(false);
    expect(isAllowedQzMessage(message({ printer: "HP", data: [item, item] }), job)).toBe(false);
    expect(isAllowedQzMessage(message({ printer: { name: "HP", file: "/tmp/x" }, data: [item] }), job)).toBe(false);
    expect(isAllowedQzMessage(message({ printer: "HP", data: [item] }), null)).toBe(false);
    expect(isAllowedQzMessage(message({ printer: "HP", data: [item] }, "print", Date.now() - 180_000), job)).toBe(
      false
    );
    expect(isAllowedQzMessage(message({}, "file.read"), job, true)).toBe(false);
    expect(isAllowedQzMessage(message({}, "printers.find"), null)).toBe(false);
    expect(isAllowedQzMessage("not json", job)).toBe(false);
  });
});

/** Discovery must work with production's script-src 'self' policy, including a
 * retry after a failed asset request. Do not contact a real workstation here. */
describe("same-origin QZ library loading", () => {
  it("loads the pinned ERP asset on demand and retries after a load failure", async () => {
    vi.resetModules();
    const printing = await import("./zebraPrint");
    const { qz } = fakeQz();
    const requested: HTMLScriptElement[] = [];
    const append = document.head.appendChild.bind(document.head);
    const spy = vi.spyOn(document.head, "appendChild").mockImplementation((node) => {
      const result = append(node);
      if (node instanceof HTMLScriptElement) {
        requested.push(node);
        queueMicrotask(() => {
          if (requested.length === 1) node.dispatchEvent(new Event("error"));
          else {
            Object.assign(window, { qz });
            node.dispatchEvent(new Event("load"));
          }
        });
      }
      return result;
    });
    try {
      await expect(printing.listPrinters()).rejects.toThrow("HMD printing library could not load");
      expect(requested[0].isConnected).toBe(false);
      await expect(printing.listPrinters()).resolves.toEqual(["HP", "Zebra"]);
      expect(requested).toHaveLength(2);
      expect(requested.every((script) => script.getAttribute("src") === "/vendor/qz-tray/2.2.5/qz-tray.js")).toBe(true);
      expect(qz.websocket.connect).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
      requested.forEach((script) => script.remove());
    }
  });
});

describe("early signed QZ discovery", () => {
  beforeEach(() => {
    setLabelBannerCompanyScope(123, 1, false);
    setAssignedPrinter("paper", "HP");
    setAssignedPrinter("sticker", "Zebra");
  });
  afterEach(() => {
    setLabelBannerCompanyScope(null, 2, false);
    setPrintMode("BROWSER");
  });
  it("preloads only the SDK, then shares the explicit print-intent discovery", async () => {
    const { qz, signed } = fakeQz();
    Object.assign(window, { qz });
    await preloadQzTray();
    expect(qz.websocket.connect).not.toHaveBeenCalled();
    expect(qz.printers.find).not.toHaveBeenCalled();
    let release!: () => void;
    const find = qz.printers.find.getMockImplementation();
    if (!find) throw new Error("expected the fake QZ printer discovery");
    qz.printers.find.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return find();
    });
    warmDualPrinterConnection();
    await vi.waitFor(() => expect(qz.printers.find).toHaveBeenCalledTimes(1));
    warmDualPrinterConnection();
    const validation = validateDualPrinters(["HP", "Zebra"], true);
    release();
    await validation;
    expect(qz.websocket.connect).toHaveBeenCalledTimes(1);
    expect(qz.printers.find).toHaveBeenCalledTimes(1);
    expect(signed).toHaveLength(1);
    expect(qz.print).not.toHaveBeenCalled();
  });
  it("uses one failed discovery for fallback rather than immediately repeating trust prompts", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    qz.websocket.connect.mockRejectedValueOnce(new Error("trust denied"));
    warmDualPrinterConnection();
    await expect(validateDualPrinters(["HP", "Zebra"], true)).rejects.toThrow("trust denied");
    expect(qz.websocket.connect).toHaveBeenCalledTimes(1);
    expect(qz.print).not.toHaveBeenCalled();
    await validateDualPrinters(["HP", "Zebra"], true);
    expect(qz.websocket.connect).toHaveBeenCalledTimes(2);
  });
  it("does not start discovery in manual mode or with incomplete assignments", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    setPrintMode("BROWSER");
    warmDualPrinterConnection();
    setPrintMode("QZ_DUAL");
    setAssignedPrinter("sticker", "");
    warmDualPrinterConnection();
    await Promise.resolve();
    expect(qz.websocket.connect).not.toHaveBeenCalled();
  });
});

describe("mixed signed PDF and native thermal jobs", () => {
  const raw = () =>
    encodeNativeStickerPage(
      new Uint8ClampedArray(NATIVE_STICKER_DOTS.width * NATIVE_STICKER_DOTS.height * 4).fill(255),
      NATIVE_STICKER_DOTS.width,
      NATIVE_STICKER_DOTS.height
    );
  it("signs exactly the assigned paper PDF and native sticker, never arbitrary raw", async () => {
    const { qz, signed } = fakeQz();
    Object.assign(window, { qz });
    setAssignedPrinter("paper", "HP");
    setAssignedPrinter("sticker", "Zebra");
    const zpl = raw();
    const result = await printLabelRequests([
      { printer: "HP", format: "A4", pdf: "JVBERi0=" },
      { printer: "Zebra", format: "sticker", nativeZpl: zpl },
    ]);
    expect(result.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(qz.print).toHaveBeenCalledTimes(2);
    expect(signed).toHaveLength(2);
    expect(qz.print.mock.calls[1][1]).toEqual([{ type: "raw", format: "command", flavor: "plain", data: zpl }]);
    const bad = await printLabelRequests([{ printer: "HP", format: "sticker", nativeZpl: zpl }]);
    expect(bad[0].status).toBe("rejected");
    const arbitrary = await printLabelRequests([
      { printer: "Zebra", format: "sticker", nativeZpl: zpl + "^XA^JUS^XZ" },
    ]);
    expect(arbitrary[0].status).toBe("rejected");
    expect(qz.print).toHaveBeenCalledTimes(2);
  });
  it("rejects modified raw command text and file destinations even with a native job grant", () => {
    const zpl = raw(),
      job = { printer: "Zebra", data: zpl, kind: "native-sticker" as const };
    const message = (printer: unknown, data: string) =>
      JSON.stringify({
        call: "print",
        timestamp: Date.now(),
        params: { printer, data: [{ type: "raw", format: "command", flavor: "plain", data }] },
      });
    expect(isAllowedQzMessage(message({ name: "Zebra" }, zpl), job)).toBe(true);
    expect(isAllowedQzMessage(message({ name: "HP" }, zpl), job)).toBe(false);
    expect(isAllowedQzMessage(message({ name: "Zebra", file: "/tmp/out" }, zpl), job)).toBe(false);
    expect(isAllowedQzMessage(message({ name: "Zebra" }, zpl + "^XA^XZ"), job)).toBe(false);
  });
});

describe("QZ print safeguards", () => {
  beforeEach(() => {
    setAssignedPrinter("paper", "HP");
    setAssignedPrinter("sticker", "Zebra");
    setLabelBannerCompanyScope(7, 1, false);
  });
  afterEach(() => {
    setLabelBannerCompanyScope(null, 2, false);
    setPrintMode("BROWSER");
  });

  it("refuses to sign a job that QZ altered, and reports the failed test print", async () => {
    const { qz, signed } = fakeQz();
    Object.assign(window, { qz });
    const print = qz.print.getMockImplementation();
    if (!print) throw new Error("expected the fake QZ print implementation");
    qz.print.mockImplementationOnce((config, data) => print({ ...config, name: "Other printer" }, data));
    await expect(printLabelPdf("HP", "A4", "JVBERi0=")).rejects.toThrow(
      "QZ request is outside the authorized label print."
    );
    expect(signed).toHaveLength(0);
  });

  it("refuses to sign a digest it never approved", async () => {
    const { qz } = fakeQz();
    const setSigner = vi.spyOn(qz.security, "setSignaturePromise");
    Object.assign(window, { qz });
    await listPrinters();
    const sign = setSigner.mock.calls[0][0];
    await expect(sign("0".repeat(64))).rejects.toThrow("QZ signature was not authorized.");
  });

  it("refuses two concurrent jobs for the same printer", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    const job = { printer: "HP", format: "A4" as const, pdf: "JVBERi0=" };
    await expect(printLabelPdfs([job, job])).rejects.toThrow("Choose different printers for concurrent label jobs.");
    expect(qz.print).not.toHaveBeenCalled();
  });

  it("does not search again while a finished search is still fresh", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    warmDualPrinterConnection();
    await validateDualPrinters(["HP", "Zebra"], true);
    warmDualPrinterConnection();
    await validateDualPrinters(["HP", "Zebra"], true);
    expect(qz.printers.find).toHaveBeenCalledTimes(1);
  });

  it("does not contact QZ without a settled company", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    setLabelBannerCompanyScope(null, 3, false);
    warmDualPrinterConnection();
    setLabelBannerCompanyScope(7, 4, true);
    warmDualPrinterConnection();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(qz.websocket.connect).not.toHaveBeenCalled();
  });

  it("drops an early search when the company changes meanwhile", async () => {
    const { qz } = fakeQz();
    Object.assign(window, { qz });
    warmDualPrinterConnection();
    const validation = validateDualPrinters(["HP", "Zebra"], true);
    setLabelBannerCompanyScope(8, 5, false);
    await expect(validation).rejects.toThrow("Print workstation or company changed.");
    expect(qz.printers.find).not.toHaveBeenCalled();
  });
});
