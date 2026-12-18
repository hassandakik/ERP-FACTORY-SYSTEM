// Camera/scanner feedback for a bale the server verified on a dispatch truck.
import type { CameraScanFeedback } from "@/components/MobileBarcodeScanner";
import { fmtKg } from "./useFactoryLoadingDispatchScannerStateHelpers";

/** Body returned by the dispatch scan endpoint for an accepted scan. */
export type VerifiedDispatchScan = {
  baleReference?: string;
  articleCode?: string;
  weightKg?: string | number;
  status?: string;
  warningMessage?: string;
};

export function verifiedScanFeedback(item: VerifiedDispatchScan, code: string): CameraScanFeedback {
  return {
    type: item.status === "REVIEW_REQUIRED" ? "warn" : "success",
    referenceNumber: item.baleReference || code,
    message:
      item.warningMessage ||
      "Verified for this truck · " + (item.articleCode || "Bale") + " · " + fmtKg(Number(item.weightKg ?? 0)) + " kg",
  };
}
