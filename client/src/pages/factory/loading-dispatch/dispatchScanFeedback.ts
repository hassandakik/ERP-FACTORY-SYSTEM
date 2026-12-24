// Camera/scanner feedback for a bale the server verified on a dispatch truck.
import { formatNumber } from "@/lib/format";
import type { CameraScanFeedback } from "@/components/MobileBarcodeScanner";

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
      "Verified for this truck · " +
        (item.articleCode || "Bale") +
        " · " +
        formatNumber(Number(item.weightKg ?? 0)) +
        " kg",
  };
}
