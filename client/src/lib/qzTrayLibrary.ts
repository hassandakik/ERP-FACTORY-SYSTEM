import { printingText } from "@/i18n/catalog/printing";

export type PrintData =
  | { type: "raw"; format: "plain"; data: string }
  | { type: "raw"; format: "command"; flavor: "plain"; data: string }
  | { type: "pixel"; format: "pdf"; flavor: "base64"; data: string };

export interface QzTray {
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

let loadingQz: Promise<QzTray> | undefined;
/** Loads the QZ Tray browser SDK once; a failed load can be retried. */
export function loadQzTray(): Promise<QzTray> {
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
        reject(new Error(printingText("printing.qzLibraryTimedOut")));
      }, 8000);
      script.onload = () => {
        clearTimeout(timer);
        const qz = (window as WindowWithQz).qz;
        if (qz) resolve(qz);
        else {
          script.remove();
          reject(new Error(printingText("printing.qzLibraryFailed")));
        }
      };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error(printingText("printing.qzLibraryFailed")));
      };
      document.head.appendChild(script);
    }).catch((error) => {
      loadingQz = undefined;
      throw error;
    });
  }
  return loadingQz;
}
