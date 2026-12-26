/** The parts of the QZ Tray browser library that label printing calls. */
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
