import { getErrorDetails } from "@shared/errorUtils";
import { readQzCredential, signQzMessage } from "./qzWorkstationCredentials";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { isNativeStickerZpl } from "./nativeStickerZpl";
import { setHybridA4Printer, setNativeStickerPrinter } from "./baleLabelFastPrintSettings";

const PRINT_MODE_KEY = "LABEL_PRINT_MODE";
const PRINTER_NAME_KEY = "LABEL_PRINTER_NAME";
const PAPER_PRINTER_KEY = "LABEL_PAPER_PRINTER_NAME";
const STICKER_PRINTER_KEY = "LABEL_STICKER_PRINTER_NAME";
export type PrintMode = "BROWSER" | "ZEBRA_RAW" | "QZ_DUAL" | "HMD_AGENT";
export type PrinterRole = "paper" | "sticker";

type PrintData =
  | { type: "raw"; format: "plain"; data: string }
  | { type: "raw"; format: "command"; flavor: "plain"; data: string }
  | { type: "pixel"; format: "pdf"; flavor: "base64"; data: string };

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
  return mode === "HMD_AGENT" || mode === "QZ_DUAL" || mode === "ZEBRA_RAW" ? mode : "BROWSER";
}
export function setPrintMode(mode: PrintMode) {
  if (getPrintMode() !== mode) earlyDiscovery = undefined;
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
  if (getAssignedPrinter(role) !== name) {
    printerDiscovery = undefined;
    earlyDiscovery = undefined;
    // Fast modes require qualification for the exact physical assignment.
    if (role === "sticker") setNativeStickerPrinter("");
    else setHybridA4Printer("");
  }
  localStorage.setItem(role === "paper" ? PAPER_PRINTER_KEY : STICKER_PRINTER_KEY, name);
}
export function isZebraMode(): boolean {
  return getPrintMode() === "ZEBRA_RAW";
}
export function isHmdAgentMode(): boolean {
  return getPrintMode() === "HMD_AGENT";
}
export function isAutomaticPrinterMode(): boolean {
  return isDualPrinterMode() || isHmdAgentMode();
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

/** Load the same-origin SDK on a printing page without contacting QZ Tray or
 * asking for certificate trust. Connection/discovery waits for print intent. */
export async function preloadQzTray(): Promise<void> {
  if (isDualPrinterMode()) await loadQzTray();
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
let connectionQz: QzTray | undefined;
type AuthorizedLabel = { printer: string; data: string; kind?: "native-sticker" };
type Authorization = { job: AuthorizedLabel | null; claimed: boolean };
const activePrints = new Set<Authorization>();
let discoveryAuthorization: Authorization | undefined;
const authorizedHashes = new Map<string, Authorization>();
const PRINTER_DISCOVERY_TTL = 60_000;
let printerDiscovery: { names: string[]; expires: number } | undefined;

function authorizationActive(auth: Authorization): boolean {
  return auth === discoveryAuthorization || activePrints.has(auth);
}
function discardAuthorization(auth: Authorization): void {
  activePrints.delete(auth);
  if (discoveryAuthorization === auth) discoveryAuthorization = undefined;
  for (const [hash, owner] of authorizedHashes) if (owner === auth) authorizedHashes.delete(hash);
}
async function qzSha256(message: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
type QzRequest = {
  call?: string;
  params?: {
    printer?: string | { name?: string; host?: string; file?: string; port?: number };
    data?: PrintData[];
  };
  timestamp?: number;
};
function parseRequest(message: string): QzRequest | null {
  try {
    const request = JSON.parse(message) as QzRequest;
    return typeof request?.timestamp === "number" && Math.abs(Date.now() - request.timestamp) <= 120_000
      ? request
      : null;
  } catch {
    return null;
  }
}
function matchesPrint(request: QzRequest, job: AuthorizedLabel): boolean {
  if (request.call !== "print" || !Array.isArray(request.params?.data) || request.params.data.length !== 1)
    return false;
  const printer = request.params.printer;
  if (printer && typeof printer === "object" && (printer.file || printer.host || printer.port)) return false;
  const item = request.params.data[0];
  if ((typeof printer === "string" ? printer : printer?.name) !== job.printer || item?.data !== job.data) return false;
  if (job.kind === "native-sticker")
    return item.type === "raw" && item.format === "command" && item.flavor === "plain" && isNativeStickerZpl(job.data);
  return item.type === "pixel" && item.format === "pdf" && item.flavor === "base64";
}
/** Only authorize discovery, exact inline PDFs, or our bounded sticker-only
 * native image grammar. Never authorize arbitrary raw, file or network operations. */
export function isAllowedQzMessage(message: string, job: AuthorizedLabel | null, discovery = false): boolean {
  const request = parseRequest(message);
  if (!request) return false;
  return request.call === "printers.find" ? discovery : Boolean(job && matchesPrint(request, job));
}
function claimAuthorization(message: string): Authorization {
  const request = parseRequest(message);
  const auth =
    request?.call === "printers.find"
      ? discoveryAuthorization
      : request &&
        Array.from(activePrints).find(
          (candidate) => !candidate.claimed && candidate.job && matchesPrint(request, candidate.job)
        );
  if (!auth || auth.claimed) throw new Error("QZ request is outside the authorized label print.");
  auth.claimed = true;
  return auth;
}

async function getConnection(signed: boolean): Promise<QzTray> {
  const credential = signed ? await readQzCredential() : null;
  if (signed && !credential)
    throw new Error("Set up a trusted workstation signing certificate in Print Settings first.");
  const identity = credential?.id ?? "legacy";
  const qz = await loadQzTray();
  // Read the current credential on each exclusive operation so removal/replacement
  // takes effect immediately. Reuse the live connection and its signing hooks.
  if (qz === connectionQz && qz.websocket.isActive() && connectionIdentity === identity) return qz;
  printerDiscovery = undefined;
  if (qz.websocket.isActive()) await qz.websocket.disconnect();
  authorizedHashes.clear();
  if (credential) {
    // QZ 2.2 hashes its JSON request before calling the signing callback.
    // Inspect the original JSON at the documented hash hook, then authorize
    // that exact SHA-256 digest once. QZ signs the digest text with RSA/SHA512.
    qz.api.setSha256Type(async (message) => {
      const auth = claimAuthorization(message);
      const hash = await qzSha256(message);
      if (!authorizationActive(auth)) throw new Error("QZ print authorization expired.");
      authorizedHashes.set(hash, auth);
      return hash;
    });
    qz.security.setCertificatePromise(async () => credential.certificate, { rejectOnFailure: true });
    qz.security.setSignatureAlgorithm("SHA512");
    qz.security.setSignaturePromise(async (hash) => {
      const auth = authorizedHashes.get(hash);
      authorizedHashes.delete(hash);
      if (!auth || !authorizationActive(auth)) throw new Error("QZ signature was not authorized.");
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
  connectionQz = qz;
  return qz;
}

let operations: Promise<unknown> = Promise.resolve();
function withQz<T>(signed: boolean, action: (qz: QzTray) => Promise<T>, beforeConnect?: () => void): Promise<T> {
  const result = operations.then(async () => {
    beforeConnect?.();
    return action(await getConnection(signed));
  });
  operations = result.catch(() => undefined);
  return result;
}
async function discoverPrinters(qz: QzTray): Promise<string[]> {
  const auth: Authorization = { job: null, claimed: false };
  discoveryAuthorization = auth;
  printerDiscovery = undefined;
  try {
    const names = await qzDeadline(qz.printers.find(), 15_000, "Printer discovery timed out.");
    printerDiscovery = { names: [...names], expires: Date.now() + PRINTER_DISCOVERY_TTL };
    return names;
  } finally {
    discardAuthorization(auth);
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
type EarlyDiscovery = {
  scope: ReturnType<typeof labelBannerCompanyScope>;
  key: string;
  promise: Promise<void>;
  status: "pending" | "ready" | "failed";
  completedAt: number;
};
let earlyDiscovery: EarlyDiscovery | undefined;
const statusOf = (entry: EarlyDiscovery): EarlyDiscovery["status"] => entry.status;
const EARLY_FAILURE_WINDOW_MS = 15_000;
const printerKey = (names: string[]) => JSON.stringify([...names].sort());
function assignedDualPrinters(): string[] {
  return [getAssignedPrinter("paper"), getAssignedPrinter("sticker")];
}
function validateConnectionPrinters(names: string[], useRecentDiscovery: boolean, guard?: () => void): Promise<void> {
  return withQz(
    true,
    async (qz) => {
      guard?.();
      // Explicit setup refreshes remain live. Ordinary printing reuses only a
      // recent list from this exact active connection, and a miss forces a scan.
      const cached = printerDiscovery;
      const printers =
        useRecentDiscovery &&
        cached &&
        cached.expires > Date.now() &&
        names.every((name) => cached.names.includes(name))
          ? cached.names
          : await discoverPrinters(qz);
      guard?.();
      for (const name of names)
        if (!name || !printers.includes(name))
          throw new Error("Assigned printer is missing: " + (name || "not configured"));
    },
    guard
  );
}

/** Start connection/discovery before the print audit or production POST, but
 * ONLY from a user-initiated print action. No print grants, jobs or toasts.
 * The real validation joins a pending matching attempt instead of connecting
 * twice; it consumes a recent failure once so a rejected trust prompt is not
 * immediately repeated by the same print click. */
export function warmDualPrinterConnection(): void {
  if (!isDualPrinterMode()) return;
  const names = assignedDualPrinters();
  if (names.some((name) => !name) || names[0] === names[1]) return;
  const scope = labelBannerCompanyScope();
  if (scope.transitioning || scope.companyId === null) return;
  const key = printerKey(names);
  const previous = earlyDiscovery;
  if (
    previous?.scope === scope &&
    previous.key === key &&
    (previous.status === "pending" ||
      (previous.status === "ready" &&
        connectionQz?.websocket.isActive() &&
        printerDiscovery &&
        printerDiscovery.expires > Date.now() &&
        names.every((name) => printerDiscovery?.names.includes(name))) ||
      (previous.status === "failed" && Date.now() - previous.completedAt < EARLY_FAILURE_WINDOW_MS))
  )
    return;
  const guard = () => {
    if (
      scope !== labelBannerCompanyScope() ||
      scope.transitioning ||
      !isDualPrinterMode() ||
      key !== printerKey(assignedDualPrinters())
    )
      throw new Error("Print workstation or company changed.");
  };
  const entry: EarlyDiscovery = {
    scope,
    key,
    status: "pending",
    completedAt: 0,
    promise: validateConnectionPrinters(names, true, guard),
  };
  earlyDiscovery = entry;
  void entry.promise.then(
    () => {
      entry.status = "ready";
      entry.completedAt = Date.now();
    },
    () => {
      entry.status = "failed";
      entry.completedAt = Date.now();
    }
  );
}

export async function validateDualPrinters(names: string[], useRecentDiscovery = false): Promise<void> {
  const warm = earlyDiscovery;
  if (
    useRecentDiscovery &&
    warm?.scope === labelBannerCompanyScope() &&
    warm.key === printerKey(names) &&
    (warm.status === "pending" || (warm.status === "failed" && Date.now() - warm.completedAt < EARLY_FAILURE_WINDOW_MS))
  ) {
    try {
      await warm.promise;
    } finally {
      // Read the status after the await: discovery settles it meanwhile.
      if (earlyDiscovery === warm && statusOf(warm) !== "ready") earlyDiscovery = undefined;
    }
    return;
  }
  await validateConnectionPrinters(names, useRecentDiscovery);
}

export type LabelPdfPrintRequest = {
  printer: string;
  format: PixelPrintFormat;
  pdf: string;
  beforeSend?: () => void;
};
export type NativeStickerPrintRequest = {
  printer: string;
  format: "sticker";
  nativeZpl: string;
  beforeSend?: () => void;
};
export type LabelPrintRequest = LabelPdfPrintRequest | NativeStickerPrintRequest;

async function sendAuthorizedLabel(qz: QzTray, config: unknown, data: PrintData, job: AuthorizedLabel): Promise<void> {
  const auth: Authorization = { job, claimed: false };
  activePrints.add(auth);
  try {
    await qzDeadline(
      qz.print(config, [data]),
      60_000,
      "QZ Tray did not confirm job submission. Check the printer queue."
    );
  } catch (error) {
    printerDiscovery = undefined;
    throw error;
  } finally {
    discardAuthorization(auth);
  }
}

/** Send separate jobs concurrently under one exclusive signed session. Each
 * authorization and acknowledgement belongs to exactly one printer/PDF pair.
 * Never automatically retry an uncertain physical submission. */
async function submitLabelPdf(qz: QzTray, request: LabelPdfPrintRequest): Promise<void> {
  const { printer, format, pdf, beforeSend } = request;
  const size = LABEL_PRINT_MM[format];
  const config = qz.configs.create(printer, {
    units: "mm",
    size,
    margins: 0,
    // Treat width/height as the physical stock (including the wide sticker).
    orientation: "portrait",
    copies: 1,
    // Preserve the verified 300-DPI PDF settings and exact page geometry.
    rasterize: false,
    scaleContent: true,
    interpolation: "nearest-neighbor",
    colorType: format === "sticker" ? "default" : "color",
    jobName: "Factory " + format + " label",
  });
  beforeSend?.();
  await sendAuthorizedLabel(
    qz,
    config,
    { type: "pixel", format: "pdf", flavor: "base64", data: pdf },
    { printer, data: pdf }
  );
}

async function submitNativeSticker(qz: QzTray, request: NativeStickerPrintRequest): Promise<void> {
  const { printer, nativeZpl, beforeSend } = request;
  if (
    !isDualPrinterMode() ||
    !printer ||
    printer !== getAssignedPrinter("sticker") ||
    printer === getAssignedPrinter("paper") ||
    !isNativeStickerZpl(nativeZpl)
  )
    throw new Error("Native ZPL is restricted to the assigned sticker printer and verified sticker graphics.");
  const config = qz.configs.create(printer, { altPrinting: false, copies: 1, jobName: "Factory native sticker label" });
  beforeSend?.();
  await sendAuthorizedLabel(
    qz,
    config,
    { type: "raw", format: "command", flavor: "plain", data: nativeZpl },
    { printer, data: nativeZpl, kind: "native-sticker" }
  );
}

/** A resolved entry means QZ accepted that job, not physical completion.
 * Keep each signed submission independent, never retry a physical job. */
export function printLabelRequests(requests: LabelPrintRequest[]): Promise<PromiseSettledResult<void>[]> {
  return withQz(true, async (qz) => {
    if (new Set(requests.map((request) => request.printer)).size !== requests.length)
      throw new Error("Choose different printers for concurrent label jobs.");
    return Promise.allSettled(
      requests.map((request) =>
        "nativeZpl" in request ? submitNativeSticker(qz, request) : submitLabelPdf(qz, request)
      )
    );
  });
}
export function printLabelPdfs(requests: LabelPdfPrintRequest[]): Promise<PromiseSettledResult<void>[]> {
  return printLabelRequests(requests);
}

/** Single-printer setup/test entry point uses the same signed path. */
export async function printLabelPdf(
  printer: string,
  format: PixelPrintFormat,
  pdf: string,
  beforeSend?: () => void
): Promise<void> {
  const [result] = await printLabelPdfs([{ printer, format, pdf, beforeSend }]);
  if (!result || result.status === "rejected")
    throw result?.status === "rejected" ? result.reason : new Error("QZ Tray did not acknowledge the test print.");
}
