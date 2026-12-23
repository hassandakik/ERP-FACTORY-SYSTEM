import { requiresColorLabelPrinting } from "@/lib/labelPrintBranding";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { withGermanGoodsBaleBrand } from "@/lib/germanGoodsBaleLabels";
// Extracted from ./WipersReEntry.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import { buildZplBatch } from "@/lib/zplBuilder";
import { getPaperFormat } from "@/components/LabelPrintSettings";
import type { A4DesignColor, LabelData } from "@/lib/labelHtml";
import { exportCreatedBalesWorkbook } from "./exportWorkbook";
import { preparePriorityWipersLabels, printLabelsInBrowser } from "./printUtils";
import { useWipersReEntryData } from "./useWipersReEntryData";
export { useWipersReEntryData } from "./useWipersReEntryData";

export function useWipersReEntryPrinting({
  createdBales,
  entryDate,
  modeApiRequest,
  setDesignPickerOpen,
  setPendingLabels,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useWipersReEntryData>>,
  "createdBales" | "entryDate" | "modeApiRequest" | "setDesignPickerOpen" | "setPendingLabels" | "toast"
>) {
  const companyName = useOptionalCompany()?.selectedCompany?.name;
  const openBrowserPrint = (entries: LabelData[], format: "A4" | "A5" | "sticker", designColor?: A4DesignColor) => {
    const labels = withGermanGoodsBaleBrand(entries, companyName);
    if (printLabelsInBrowser(labels, format, designColor)) return;
    setPendingLabels(labels);
    setDesignPickerOpen(true);
  };

  const handlePrint = async (format: "A4" | "A5" | "sticker") => {
    if (!createdBales || createdBales.length === 0) return;
    const prepared = await preparePriorityWipersLabels(createdBales, modeApiRequest, toast);
    if (!prepared) return;
    const labels = withGermanGoodsBaleBrand(prepared, companyName);

    if (isZebraMode() && format === "sticker" && !requiresColorLabelPrinting(labels)) {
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
    if (isZebraMode() && format === "sticker" && requiresColorLabelPrinting(labels)) toast({ title: "Color labels use browser printing", description: "Zebra RAW is monochrome; use a color printer to retain the logo panel and priority markings." });
    openBrowserPrint(labels, format);
  };

  const handlePrintAll = async () => {
    if (!createdBales || createdBales.length === 0) return;
    const labels = await preparePriorityWipersLabels(createdBales, modeApiRequest, toast);
    if (!labels) return;
    const paperFormat = getPaperFormat();
    if (paperFormat === "A4") {
      openBrowserPrint(labels, "A4");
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
