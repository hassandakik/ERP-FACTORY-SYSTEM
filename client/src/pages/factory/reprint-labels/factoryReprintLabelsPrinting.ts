import { writeBaleLabelWindow } from "@/lib/baleLabelPrintWindow";
import { requiresColorLabelPrinting } from "@/lib/labelPrintBranding";
import { needsFactoryBaleBannerPicker, withGermanGoodsBaleBrand } from "@/lib/germanGoodsBaleLabels";
// Extracted from ./useFactoryReprintLabelsState.ts: bale filtering, label preparation and browser/Zebra printing of reprints.
import { getErrorDetails } from "@shared/errorUtils";
import { assertReprintMatchesPrepared, preparePriorityPrintLabels } from "@/lib/priorityPrintPreflight";
import type { getApiRequest } from "@/lib/factoryApi";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import { buildZplBatch } from "@/lib/zplBuilder";
import { getPaperFormat } from "@/components/LabelPrintSettings";
import {
  type A4DesignColor,
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  type LabelData,
  prefetchBannersForPrint,
} from "@/lib/labelHtml";
import type { useToast } from "@/hooks/use-toast";

export interface ReprintLocation {
  id: number;
  code: string;
  name: string;
  city: string | null;
  country: string | null;
}

export interface ReprintBaleRow {
  bale: {
    id: number;
    baleCode: string;
    referenceNumber: string;
    articleCode: string | null;
    productName: string | null;
    category: string | null;
    weightKg: string;
    quantity: number;
    status: string;
  };
  product: {
    id: number;
    articleCode: string;
    name: string;
    labelDesignColor?: string | null;
  } | null;
}

type Toast = ReturnType<typeof useToast>["toast"];
type ModeApiRequest = ReturnType<typeof getApiRequest>;

const baleArticleCode = (row: ReprintBaleRow) => row.product?.articleCode || row.bale.articleCode || "";

export function uniqueBaleArticleCodes(balesData: ReprintBaleRow[]): string[] {
  const codes = new Set<string>();
  for (const row of balesData) {
    const code = baleArticleCode(row);
    if (code) codes.add(code);
  }
  return Array.from(codes).sort();
}

function baleMatchesSearch(row: ReprintBaleRow, artCode: string, search: string): boolean {
  const term = search.toLowerCase();
  const refNum = (row.bale.referenceNumber || "").toLowerCase();
  const baleCode = (row.bale.baleCode || "").toLowerCase();
  const prodName = (row.bale.productName || row.product?.name || "").toLowerCase();
  return (
    refNum.includes(term) || baleCode.includes(term) || prodName.includes(term) || artCode.toLowerCase().includes(term)
  );
}

export function filterReprintBales(
  balesData: ReprintBaleRow[],
  search: string,
  articleCodeFilters: Set<string>
): ReprintBaleRow[] {
  return balesData.filter((row) => {
    const artCode = baleArticleCode(row);
    if (articleCodeFilters.size > 0 && !articleCodeFilters.has(artCode)) return false;
    if (!search.trim()) return true;
    return baleMatchesSearch(row, artCode, search);
  });
}

/** Opens the paper sheet and the sticker sheet in two print windows; false when both were blocked. */
function openLabelPrintWindows(labels: LabelData[], fmt: string, toast: Toast, designColor?: A4DesignColor): boolean {

  const w1 = window.open("", "_blank", "width=800,height=900");
  if (w1) {
    writeBaleLabelWindow(w1, () => fmt === "A5" ? generateA5LabelsHtml(labels, designColor) : generateCombinedLabelsHtml(labels, designColor), (message) => toast({ title: "Label printing failed", description: message, variant: "destructive" }));
  }
  const w2 = window.open("", "_blank", "width=400,height=600");
  if (w2) {
    writeBaleLabelWindow(w2, () => generateStickerLabelsHtml(labels, designColor), (message) => toast({ title: "Label printing failed", description: message, variant: "destructive" }));
  }
  return Boolean(w1 || w2);
}

export function createOpenBrowserPrint(
  toast: Toast,
  askForDesign: (labels: LabelData[]) => void,
  companyName?: string | null
): (labels: LabelData[], designColor?: A4DesignColor) => void {
  return (entries, designColor) => {
    const labels = withGermanGoodsBaleBrand(entries, companyName);
    prefetchBannersForPrint();
    const fmt = getPaperFormat();
    if (needsFactoryBaleBannerPicker(fmt, designColor, labels)) {
      askForDesign(labels);
      return;
    }
    if (!openLabelPrintWindows(labels, fmt, toast, designColor)) {
      toast({ title: "Warning", description: "Please allow pop-ups to print labels", variant: "destructive" });
    }
  };
}

function reprintLabelsOf(rowsToPrint: ReprintBaleRow[]): LabelData[] {
  return rowsToPrint.map((row) => ({
    referenceNumber: row.bale.referenceNumber || row.bale.baleCode,
    articleCode: row.product?.articleCode || row.bale.articleCode || row.bale.category || "",
    pieces: row.bale.quantity || 1,
    approxWeightKg: row.bale.weightKg || "0",
    productName: row.bale.productName || row.product?.name || row.bale.category || "",
    designColor: row.product?.labelDesignColor || undefined,
  }));
}

/** Server-prepared labels for the rows, with each reprint recorded against its bale. */
async function prepareReprintLabels(
  rowsToPrint: ReprintBaleRow[],
  initialLabels: LabelData[],
  modeApiRequest: ModeApiRequest
) {
  const labels = await preparePriorityPrintLabels(
    initialLabels,
    modeApiRequest,
    rowsToPrint.map((row) => row.bale.id)
  );
  // Keep existing per-bale reprint audit records. They repeat the same
  // server assignment lookup idempotently and must agree with the labels.
  for (const [index, row] of rowsToPrint.entries()) {
    const response = await modeApiRequest("POST", "/api/bale-label-prints/reprint", { baleId: row.bale.id });
    await assertReprintMatchesPrepared(response, labels[index]);
  }
  return labels;
}

async function printLabels(labels: LabelData[], toast: Toast, openBrowserPrint: (labels: LabelData[]) => void) {
  if (isZebraMode() && !requiresColorLabelPrinting(labels)) {
    try {
      const zpl = buildZplBatch(labels, true);
      await printRawZpl(zpl);
      toast({ title: `${labels.length} label(s) sent to Zebra printer` });
    } catch (err) {
      toast({
        title: "Zebra print failed — falling back to browser",
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
      openBrowserPrint(labels);
    }
  } else {
    if (isZebraMode()) toast({ title: "Color labels use browser printing", description: "Zebra RAW is monochrome; use a color printer to retain the logo panel and priority markings." });
    openBrowserPrint(labels);
  }
}

export async function reprintSelectedBales({
  rowsToPrint,
  modeApiRequest,
  toast,
  openBrowserPrint,
  companyName,
}: {
  rowsToPrint: ReprintBaleRow[];
  modeApiRequest: ModeApiRequest;
  toast: Toast;
  openBrowserPrint: (labels: LabelData[]) => void;
  companyName?: string | null;
}) {
  if (rowsToPrint.length === 0) {
    toast({ title: "Nothing selected", description: "Tick at least one bale to print.", variant: "destructive" });
    return;
  }

  let labels = reprintLabelsOf(rowsToPrint);
  try {
    labels = await prepareReprintLabels(rowsToPrint, labels, modeApiRequest);
  } catch (error) {
    toast({
      title: "Reprint preparation failed",
      description: getErrorDetails(error).message,
      variant: "destructive",
    });
    return;
  }

  await printLabels(withGermanGoodsBaleBrand(labels, companyName), toast, openBrowserPrint);
}
