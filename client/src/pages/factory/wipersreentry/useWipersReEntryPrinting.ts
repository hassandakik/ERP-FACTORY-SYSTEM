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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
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
  const { t } = useModuleTranslation(factoryRawCatalog);
  const companyName = useOptionalCompany()?.selectedCompany?.name;
  const openBrowserPrint = (
    entries: LabelData[],
    format: "A4" | "A5" | "sticker",
    designColor?: A4DesignColor,
    reviewSticker = false
  ) => {
    const labels = withGermanGoodsBaleBrand(entries, companyName);
    if (printLabelsInBrowser(labels, format, designColor, reviewSticker)) return;
    setPendingLabels(labels);
    setDesignPickerOpen(true);
  };

  const handlePrint = async (format: "A4" | "A5" | "sticker") => {
    if (!createdBales || createdBales.length === 0) return;
    const prepared = await preparePriorityWipersLabels(createdBales, modeApiRequest, toast);
    if (!prepared) return;
    const labels = withGermanGoodsBaleBrand(prepared, companyName);

    let started = false;
    if (isZebraMode() && format === "sticker" && !requiresColorLabelPrinting(labels)) {
      try {
        const zpl = buildZplBatch(labels, true);
        await printRawZpl(zpl, undefined, () => {
          started = true;
        });
        toast({ title: t("factory-raw.labelsSentToZebra") });
        return;
      } catch (err) {
        toast({
          title: t("factory-raw.zebraFailed"),
          description: t("factory-raw.usingBrowserPrint", { message: String(getErrorDetails(err).message) }),
          variant: "destructive",
        });
      }
    }
    if (isZebraMode() && format === "sticker" && requiresColorLabelPrinting(labels))
      toast({ title: t("factory-raw.colorLabelsUseBrowser"), description: t("factory-raw.zebraRawIsMonochrome") });
    openBrowserPrint(labels, format, undefined, started);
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
        title: t("factory-raw.exportFailed"),
        description: getErrorDetails(err).optionalMessage || t("factory-raw.couldNotGenerateExcel"),
        variant: "destructive",
      });
    }
  };
  return { exportCsv, handlePrint, handlePrintAll, openBrowserPrint };
}
