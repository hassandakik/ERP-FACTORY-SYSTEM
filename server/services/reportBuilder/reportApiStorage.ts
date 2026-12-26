import { createPrivateReportStore, type PrivateArchiveStore } from "./automation-grant/privateReportStore";
import { TemplateError } from "./templateAccess";
let configured: Promise<PrivateArchiveStore> | undefined;
/** Missing settings, an unmounted volume or a missing marker all report STORAGE_UNAVAILABLE (HTTP 503). */
export function reportApiStore(): Promise<PrivateArchiveStore> {
  const root = process.env.REPORT_BUILDER_STORAGE_ROOT;
  const encoded = process.env.REPORT_BUILDER_STORAGE_KEY_HEX;
  if (!root || !encoded || !/^[a-fA-F0-9]{64}$/.test(encoded))
    throw new TemplateError("STORAGE_UNAVAILABLE", "Private storage unavailable");
  configured ??= createPrivateReportStore({ root, encryptionKey: Buffer.from(encoded, "hex") }).catch(() => {
    configured = undefined;
    throw new TemplateError("STORAGE_UNAVAILABLE", "Private storage unavailable");
  });
  return configured;
}
