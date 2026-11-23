// Extracted from ./WipersReEntry.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import { buildZplBatch } from "@/lib/zplBuilder";
import { getPaperFormat } from "@/components/LabelPrintSettings";
import type { A4DesignColor, LabelData } from "@/lib/labelHtml";
import { exportCreatedBalesWorkbook } from "./wipersreentry/exportWorkbook";
import { preparePriorityWipersLabels, printLabelsInBrowser } from "./wipersreentry/printUtils";
import { useWipersReEntryStatePart1 } from "./useWipersReEntryStatePart1Helpers";
export { useWipersReEntryStatePart1 } from "./useWipersReEntryStatePart1Helpers";

export function useWipersReEntryStatePart2({
  createdBales,
  entryDate,
  modeApiRequest,
  setDesignPickerOpen,
  setPendingLabels,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useWipersReEntryStatePart1>>,
  "createdBales" | "entryDate" | "modeApiRequest" | "setDesignPickerOpen" | "setPendingLabels" | "toast"
>) {
  const openBrowserPrint = (labels: LabelData[], format: "A4" | "A5" | "sticker", designColor?: A4DesignColor) => {
    if (printLabelsInBrowser(labels, format, designColor)) return;
    setPendingLabels(labels);
    setDesignPickerOpen(true);
  };

  const handlePrint = async (format: "A4" | "A5" | "sticker") => {
    if (!createdBales || createdBales.length === 0) return;
    const labels = await preparePriorityWipersLabels(createdBales, modeApiRequest, toast);
    if (!labels) return;

    if (isZebraMode() && format === "sticker" && !labels.some((label) => label.priorityColor)) {
      try {
        const zpl = buildZplBatch(labels, true);
        await printRawZpl(zpl);
        toast({ title: "Labels sent to Zebra printer" });
        return;
      } catch (err) {
        toast({
          title: "Zebra failed",
          description: getErrorDetails(err).message + " — using browser print",
          variant: "destructive",
        });
      }
    }
    openBrowserPrint(labels, format);
  };

  const handlePrintAll = async () => {
    if (!createdBales || createdBales.length === 0) return;
    const labels = await preparePriorityWipersLabels(createdBales, modeApiRequest, toast);
    if (!labels) return;
    const paperFormat = getPaperFormat();
    if (paperFormat === "A4") {
      setPendingLabels(labels);
      setDesignPickerOpen(true);
    } else {
      openBrowserPrint(labels, "sticker");
    }
  };

  const exportCsv = async () => {
    if (!createdBales) return;
    try {
      await exportCreatedBalesWorkbook(createdBales, entryDate);
    } catch (err) {
      toast({
        title: "Export failed",
        description: getErrorDetails(err).optionalMessage || "Could not generate Excel file.",
        variant: "destructive",
      });
    }
  };
  return { exportCsv, handlePrint, handlePrintAll, openBrowserPrint };
}
