import { warmLabelPrintIntent } from "./baleLabelWarmup";
/** Printing of bale labels: the paper sheet in the chosen size and the sticker sheet. */
import { getPaperFormat } from "@/components/LabelPrintSettings";
import { routeBaleLabelJobs } from "@/lib/baleLabelPrinterRouting";
import {
  type A4DesignColor,
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  type LabelData,
  withSelectedLabelArtwork,
} from "@/lib/labelHtml";

/** Prints both sheets of the labels, on the assigned printers or in browser windows. */
export function printLabelSheets(
  labels: LabelData[],
  designColor: A4DesignColor | undefined,
  options: Parameters<typeof routeBaleLabelJobs>[1]
) {
  if (labels.length) warmLabelPrintIntent(labels);
  const snapshot = labels.map((label) => ({ ...label }));
  const format = getPaperFormat();
  const paperHtml = format === "A5" ? generateA5LabelsHtml : generateCombinedLabelsHtml;
  const sheets = [
    { format, render: withSelectedLabelArtwork(() => paperHtml(snapshot, designColor), snapshot, designColor) },
    {
      format: "sticker" as const,
      render: withSelectedLabelArtwork(() => generateStickerLabelsHtml(snapshot, designColor), snapshot, designColor),
    },
  ];
  return routeBaleLabelJobs(labels.length ? sheets : [], options);
}
