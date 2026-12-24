import { getErrorDetails } from "@shared/errorUtils";
import { readQzCredential, signQzMessage } from "./qzWorkstationCredentials";

const PRINT_MODE_KEY = "LABEL_PRINT_MODE";
const PRINTER_NAME_KEY = "LABEL_PRINTER_NAME";
const PAPER_PRINTER_KEY = "LABEL_PAPER_PRINTER_NAME";
const STICKER_PRINTER_KEY = "LABEL_STICKER_PRINTER_NAME";
export type PrintMode = "BROWSER" | "ZEBRA_RAW" | "QZ_DUAL";
export type PrinterRole = "paper" | "sticker";

type PrintData =
  { type: "raw"; format: "plain"; data: string } | { type: "pixel"; format: "pdf"; flavor: "base64"; data: string };

interface QzTray {
  api: { setSha256Type: (hash: (message: string) => Promise<string>) => void };
  security: {
    setCertificatePromise: (factory: () => Promise<string>, options?: { rejectOnFailure: boolean }) => void;
    setSignatureAlgorithm: (algorithm: "SHA512") => void;
    setSignaturePromise: (factory: (message: string) => Promise<string>) => void;
  };
  websocket: { isActive: () => boolean; connect: () => Promise<void>; disconnect: () => Promise<void> };
  printers: { find: () => Promise<string[]> };
  configs: { create: (printer: string, options: Record<string, unknown>) => unknown };
  print: (config: unknown, data: PrintData[]) => Promise<void>;
}
type WindowWithQz = Window & typeof globalThis & { qz?: QzTray };
export function getPrintMode(): PrintMode {
  const mode = localStorage.getItem(PRINT_MODE_KEY);
  return mode === "QZ_DUAL" || mode === "ZEBRA_RAW" ? mode : "BROWSER";
}
export function setPrintMode(mode: PrintMode) {
  localStorage.setItem(PRINT_MODE_KEY, mode);
}
export function getPrinterName(): string {
  return localStorage.getItem(PRINTER_NAME_KEY) || "";
}
export function setPrinterName(name: string) {
  localStorage.setItem(PRINTER_NAME_KEY, name);
}
export function getAssignedPrinter(role: PrinterRole): string {
  return localStorage.getItem(role === "paper" ? PAPER_PRINTER_KEY : STICKER_PRINTER_KEY) || "";
}
export function setAssignedPrinter(role: PrinterRole, name: string): void {
  localStorage.setItem(role === "paper" ? PAPER_PRINTER_KEY : STICKER_PRINTER_KEY, name);
}
export function isZebraMode(): boolean {
  return getPrintMode() === "ZEBRA_RAW";
}
export function isDualPrinterMode(): boolean {
  return getPrintMode() === "QZ_DUAL";
}

let loadingQz: Promise<QzTray> | undefined;
function loadQzTray(): Promise<QzTray> {
  const existing = (window as WindowWithQz).qz;
  if (existing) return Promise.resolve(existing);
  if (!loadingQz) {
    loadingQz = new Promise<QzTray>((resolve, reject) => {
      const script = document.createElement("script");
      // QZ's pinned, unmodified browser SDK is served by this ERP origin.
      // Production CSP intentionally permits only same-origin scripts.
      script.src = "/vendor/qz-tray/2.2.5/qz-tray.js";
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error("QZ Tray library timed out."));
      }, 8000);
      script.onload = () => {
        clearTimeout(timer);
        const qz = (window as WindowWithQz).qz;
        if (qz) resolve(qz);
        else {
          script.remove();
          reject(new Error("HMD printing library could not load. Refresh the ERP and try again."));
        }
      };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error("HMD printing library could not load. Refresh the ERP and try again."));
      };
      document.head.appendChild(script);
    }).catch((error) => {
      loadingQz = undefined;
      throw error;
    });
  }
  return loadingQz;
}

async function qzDeadline<T>(operation: Promise<T>, timeout: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeout);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

let connectionIdentity: string | undefined;
let allowedPdf: { printer: string; data: string } | null = null;
let discoveryAllowed = false;
const authorizedHashes = new Set<string>();
async function qzSha256(message: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
/** Only authorize discovery and the precise in-memory PDF sent to a selected printer.
 * Never authorize filesystem, socket, USB, raw or arbitrary network operations. */
export function isAllowedQzMessage(message: string, job: typeof allowedPdf, discovery = false): boolean {
  try {
    const request = JSON.parse(message) as {
      call?: string;
      params?: {
        printer?: string | { name?: string; host?: string; file?: string; port?: number };
        data?: PrintData[];
      };
      timestamp?: number;
    };
    if (typeof request.timestamp !== "number" || Math.abs(Date.now() - request.timestamp) > 120_000) return false;
    if (request.call === "printers.find") return discovery;
    if (request.call !== "print" || !job || request.params?.data?.length !== 1) return false;
    const printer = request.params.printer;
    if (printer && typeof printer === "object" && (printer.file || printer.host || printer.port)) return false;
    const item = request.params.data[0];
    return (
      (typeof printer === "string" ? printer : printer?.name) === job.printer &&
      item.type === "pixel" &&
      item.format === "pdf" &&
      item.flavor === "base64" &&
      item.data === job.data
    );
  } catch {
    return false;
  }
}

async function getConnection(signed: boolean): Promise<QzTray> {
  const credential = signed ? await readQzCredential() : null;
  if (signed && !credential)
    throw new Error("Set up a trusted workstation signing certificate in Print Settings first.");
  const identity = credential?.id ?? "legacy";
  const qz = await loadQzTray();
  if (qz.websocket.isActive() && connectionIdentity !== identity) await qz.websocket.disconnect();
  authorizedHashes.clear();
  if (credential) {
    // QZ 2.2 hashes its JSON request before calling the signing callback.
    // Inspect the original JSON at the documented hash hook, then authorize
    // that exact SHA-256 digest once. QZ signs the digest text with RSA/SHA512.
    qz.api.setSha256Type(async (message) => {
      if (!isAllowedQzMessage(message, allowedPdf, discoveryAllowed))
        throw new Error("QZ request is outside the authorized label print.");
      const hash = await qzSha256(message);
      authorizedHashes.add(hash);
      return hash;
    });
    qz.security.setCertificatePromise(async () => credential.certificate, { rejectOnFailure: true });
    qz.security.setSignatureAlgorithm("SHA512");
    qz.security.setSignaturePromise(async (hash) => {
      if (!authorizedHashes.delete(hash)) throw new Error("QZ signature was not authorized.");
      return signQzMessage(credential, hash);
    });
  } else {
    qz.api.setSha256Type(qzSha256);
    qz.security.setCertificatePromise(async () => "");
    qz.security.setSignaturePromise(async () => "");
  }
  if (!qz.websocket.isActive()) {
    try {
      await qzDeadline(qz.websocket.connect(), 20_000, "QZ Tray connection timed out.");
    } catch (error) {
      throw new Error(
        "Cannot connect to QZ Tray. Check that QZ Tray is installed, running and trusted on this PC. " +
          getErrorDetails(error).message,
        { cause: error }
      );
    }
  }
  connectionIdentity = identity;
  return qz;
}

let operations: Promise<unknown> = Promise.resolve();
function withQz<T>(signed: boolean, action: (qz: QzTray) => Promise<T>): Promise<T> {
  const result = operations.then(async () => action(await getConnection(signed)));
  operations = result.catch(() => undefined);
  return result;
}
async function discoverPrinters(qz: QzTray): Promise<string[]> {
  discoveryAllowed = true;
  try {
    return await qzDeadline(qz.printers.find(), 15_000, "Printer discovery timed out.");
  } finally {
    discoveryAllowed = false;
    authorizedHashes.clear();
  }
}
export function listPrinters(): Promise<string[]> {
  return withQz(isDualPrinterMode(), discoverPrinters);
}
export function printRawZpl(zplData: string, printerName?: string): Promise<void> {
  return withQz(false, async (qz) => {
    const printer = printerName || getPrinterName();
    if (!printer) throw new Error("No Zebra printer selected. Go to Print Settings and select your label printer.");
    await qz.print(qz.configs.create(printer, { altPrinting: false }), [
      { type: "raw", format: "plain", data: zplData },
    ]);
  });
}
export type PixelPrintFormat = "A4" | "A5" | "sticker";
export const LABEL_PRINT_MM = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  sticker: { width: 76.2, height: 50.038 },
} as const;
export async function validateDualPrinters(names: string[]): Promise<void> {
  const printers = await withQz(true, discoverPrinters);
  for (const name of names)
    if (!name || !printers.includes(name))
      throw new Error("Assigned printer is missing: " + (name || "not configured"));
}

/** The driver must support the requested paper stock. A resolved promise means
 * QZ accepted the job, not that a physical sheet exited the printer. */
export function printLabelPdf(
  printer: string,
  format: PixelPrintFormat,
  pdf: string,
  beforeSend?: () => void
): Promise<void> {
  return withQz(true, async (qz) => {
    const size = LABEL_PRINT_MM[format];
    const config = qz.configs.create(printer, {
      units: "mm",
      size,
      margins: 0,
      // Treat width/height as the physical stock (including the wide sticker).
      // In QZ 2.2, landscape additionally swaps the PDF imageable area, which
      // can rotate or clip custom thermal stock. The PDF is already oriented.
      orientation: "portrait",
      copies: 1,
      // The document already contains a 300-DPI page image. Avoid QZ/PDFBox
      // rasterizing again at the printer driver DPI, and fit within its page.
      rasterize: false,
      scaleContent: true,
      interpolation: "nearest-neighbor",
      colorType: format === "sticker" ? "default" : "color",
      jobName: "Factory " + format + " label",
    });
    allowedPdf = { printer, data: pdf };
    try {
      beforeSend?.();
      await qzDeadline(
        qz.print(config, [{ type: "pixel", format: "pdf", flavor: "base64", data: pdf }]),
        60_000,
        "QZ Tray did not confirm job submission. Check the printer queue."
      );
    } finally {
      allowedPdf = null;
      authorizedHashes.clear();
    }
  });
}
