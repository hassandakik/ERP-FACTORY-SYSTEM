import { writeBaleLabelPair, writeBaleLabelWindow } from "@/lib/baleLabelPrintWindow";
import { needsFactoryBaleBannerPicker } from "@/lib/germanGoodsBaleLabels";
import { getErrorDetails } from "@shared/errorUtils";
import {
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  prefetchBannersForPrint,
  type A4DesignColor,
  type LabelData,
} from "@/lib/labelHtml";
import { preparePriorityPrintLabels, type PrintRequest } from "@/lib/priorityPrintPreflight";
import type { CreatedBale } from "./types";

export type WipersPrintFormat = "A4" | "A5" | "sticker";

export function buildLabelData(bales: CreatedBale[]): LabelData[] {
  return bales.map((bale) => ({
    referenceNumber: bale.referenceNumber,
    articleCode: bale.articleCode || "",
    pieces: 1,
    approxWeightKg: bale.weightKg || "0",
    productName: bale.productName || "",
    designColor: bale.labelDesignColor || undefined,
  }));
}

/**
 * Server-confirmed labels carrying each bale's saved priority color, or null
 * after a toast explained why printing must not go ahead.
 */
export function preparePriorityWipersLabels(
  bales: CreatedBale[],
  request: PrintRequest,
  toast: (props: { title: string; description?: string; variant?: "destructive" }) => unknown
): Promise<LabelData[] | null> {
  return preparePriorityPrintLabels(
    buildLabelData(bales),
    request,
    bales.map((bale) => bale.id)
  ).catch((error) => {
    toast({
      title: "Priority print preparation failed",
      description: getErrorDetails(error).message,
      variant: "destructive",
    });
    return null;
  });
}

/** Returns false only when A4 still needs a design-color choice. */
export function printLabelsInBrowser(
  labels: LabelData[],
  format: WipersPrintFormat,
  designColor?: A4DesignColor
): boolean {
  prefetchBannersForPrint();
  if (needsFactoryBaleBannerPicker(format, designColor, labels)) return false;

  const popup = window.open("", "_blank");
  if (format === "sticker") {
    if (popup) writeBaleLabelWindow(popup, () => generateStickerLabelsHtml(labels, designColor));
  } else {
    const stickerWindow = window.open("", "_blank");
    writeBaleLabelPair(
      popup,
      stickerWindow,
      () => format === "A5" ? generateA5LabelsHtml(labels, designColor) : generateCombinedLabelsHtml(labels, designColor),
      () => generateStickerLabelsHtml(labels, designColor),
    );
  }
  return true;
}
