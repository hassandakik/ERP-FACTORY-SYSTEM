// Camera/scanner feedback for a bale the server verified on a dispatch truck.
import { formatNumber } from "@/lib/format";
import type { CameraScanFeedback } from "@/components/MobileBarcodeScanner";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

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
      factoryLoadingText("factory-loading.verifiedForThisTruck", {
        articleCode: String(item.articleCode || factoryLoadingText("factory-loading.bale")),
        weightKg: String(formatNumber(Number(item.weightKg ?? 0))),
      }),
  };
}
