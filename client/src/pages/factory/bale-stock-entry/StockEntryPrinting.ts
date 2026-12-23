import { writeBaleLabelPair } from "@/lib/baleLabelPrintWindow";
import { requiresColorLabelPrinting } from "@/lib/labelPrintBranding";
import { getErrorDetails } from "@shared/errorUtils";
import {
  type LabelData,
  type A4DesignColor,
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  prefetchBannersForPrint,
} from "@/lib/labelHtml";
import { getPaperFormat } from "@/components/LabelPrintSettings";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import { buildZplBatch } from "@/lib/zplBuilder";
import type { FactoryBaleProduct } from "@shared/schema";
import type { useToast } from "@/hooks/use-toast";

interface PrintBale {
  id: number;
  productId: number;
  referenceNumber: string;
  articleCode?: string | null;
  productName?: string | null;
  weightKg: string;
}

interface PrintCartItem {
  productId: number;
  product: Pick<FactoryBaleProduct, "articleCode" | "code">;
  overrideLogoId: number | null;
}

type RequestDelegate = (method: string, url: string, data?: unknown) => Promise<Response>;
type ToastFn = ReturnType<typeof useToast>["toast"];
type AutoAssignment = {
  baleId: number;
  orderId: number;
  color: string;
  priority: number;
};

export const openBrowserPrint = (
  labels: LabelData[],
  designColor: A4DesignColor | undefined,
  preOpenedWindowsRef: React.MutableRefObject<{ a4: Window | null; sticker: Window | null } | null>,
  toast?: ToastFn
) => {
  // Kick off banner prefetch now (user has clicked Print) so high-res images
  // are ready by the time the print window tries to render them.
  prefetchBannersForPrint();
  const paperFormat = getPaperFormat();
  // All received bales need their full-size label as well as the sticker.
  const labelsForA4 = labels;

  const preOpened = preOpenedWindowsRef.current;
  preOpenedWindowsRef.current = null;

  if (!labelsForA4.length) {
    if (preOpened?.a4 && !preOpened.a4.closed) preOpened.a4.close();
    if (preOpened?.sticker && !preOpened.sticker.closed) preOpened.sticker.close();
    return;
  }
  const paperWindow = preOpened?.a4 && !preOpened.a4.closed ? preOpened.a4 : window.open("", "_blank");
  const stickerWindow = preOpened?.sticker && !preOpened.sticker.closed ? preOpened.sticker : window.open("", "_blank");
  const opened = writeBaleLabelPair(
    paperWindow,
    stickerWindow,
    () => paperFormat === "A5" ? generateA5LabelsHtml(labelsForA4, designColor) : generateCombinedLabelsHtml(labelsForA4, designColor),
    () => generateStickerLabelsHtml(labels, designColor),
    toast ? (message) => toast({ title: "Label printing failed", description: message, variant: "destructive" }) : undefined
  );
  if (!opened) toast?.({ title: "Print popup blocked", description: "Allow pop-ups to print the paper and sticker labels.", variant: "destructive" });
};

export const printLabels = async (
  bales: PrintBale[],
  cart: PrintCartItem[],
  baleProducts: FactoryBaleProduct[] | undefined,
  selectedLogoId: number | null,
  modeApiRequest: RequestDelegate,
  toast: ToastFn,
  preOpenedWindowsRef: React.MutableRefObject<{ a4: Window | null; sticker: Window | null } | null>,
  autoAllocations: AutoAssignment[] = [],
  autoModeEnabled = false,
  defaultLogo?: LabelData["defaultLogo"]
) => {
  try {
    const printPayload = {
      bales: bales.map((bale) => {
        const cartItem = cart.find((c) => c.productId === bale.productId);
        return {
          productionBaleId: bale.id,
          productId: bale.productId,
          articleCode: bale.articleCode || cartItem?.product.articleCode || cartItem?.product.code || "",
          pieces: 1,
          approxWeightKg: bale.weightKg || "0",
        };
      }),
    };
    // Stock Entry created its allocations transactionally. The print endpoint
    // can see a newly enabled priority between stock creation and printing:
    // wait for its definitive assignment snapshots BEFORE building the labels.
    // This prevents a normal label from being printed for an allocated bale.
    const assignmentMap = new Map(autoAllocations.map((row) => [row.baleId, row]));
    try {
      const response = await modeApiRequest("POST", "/api/bale-label-prints", printPayload);
      const result = (await response.json()) as { priorityAllocations?: AutoAssignment[] };
      for (const allocation of result.priorityAllocations ?? []) {
        assignmentMap.set(allocation.baleId, allocation);
      }
    } catch (error) {
      // Preserve the old best-effort audit behavior while OFF; when the new
      // workflow is ON, fail closed rather than print labels with stale colors.
      if (autoModeEnabled) throw error;
    }

    const labels: LabelData[] = bales.map((bale) => {
      const product = baleProducts?.find((p) => p.id === bale.productId);
      const cartItem = cart.find((c) => c.productId === bale.productId);
      const logoId = cartItem?.overrideLogoId || selectedLogoId;
      const assignment = assignmentMap.get(bale.id);
      const effectiveColor: A4DesignColor | null = logoId
        ? null
        : (product?.labelDesignColor as A4DesignColor | null | undefined) || null;
      return {
        referenceNumber: bale.referenceNumber,
        articleCode: bale.articleCode || cartItem?.product.articleCode || cartItem?.product.code || "",
        pieces: 1,
        approxWeightKg: bale.weightKg || "0",
        productName: bale.productName || "",
        ...(defaultLogo ? { defaultLogo } : {}),
        ...(logoId ? { customerLogoUrl: `/api/factory/customer-logos/${logoId}/image` } : {}),
        ...(assignment
          ? {
              priorityColor: assignment.color,
              priorityOrderId: assignment.orderId,
              priorityNumber: assignment.priority,
            }
          : {}),
        ...(effectiveColor ? { designColor: effectiveColor } : {}),
      };
    });

    // Full-color branding and priority boxes cannot be reproduced by raw monochrome ZPL.
    await sendPreparedLabels(labels, toast, preOpenedWindowsRef);
  } catch (error) {
    // Do not leave blank pre-opened print tabs behind when preparation fails.
    const preOpened = preOpenedWindowsRef.current;
    preOpenedWindowsRef.current = null;
    if (preOpened?.a4 && !preOpened.a4.closed) preOpened.a4.close();
    if (preOpened?.sticker && !preOpened.sticker.closed) preOpened.sticker.close();
    toast({ title: "Print Error", description: getErrorDetails(error).message, variant: "destructive" });
  }
};

async function sendPreparedLabels(
  labels: LabelData[],
  toast: ToastFn,
  preOpenedWindowsRef: Parameters<typeof printLabels>[6]
) {
  if (isZebraMode() && !requiresColorLabelPrinting(labels)) {
    try {
      await printRawZpl(buildZplBatch(labels, true));
      toast({ title: "Labels sent to Zebra printer" });
      if (preOpenedWindowsRef.current) {
        if (preOpenedWindowsRef.current.a4) preOpenedWindowsRef.current.a4.close();
        if (preOpenedWindowsRef.current.sticker) preOpenedWindowsRef.current.sticker.close();
        preOpenedWindowsRef.current = null;
      }
    } catch {
      openBrowserPrint(labels, undefined, preOpenedWindowsRef, toast);
    }
  } else {
    if (isZebraMode()) {
      toast({ title: "Color labels use browser printing", description: "Zebra RAW is monochrome; use a color printer to retain the logo panel and priority markings." });
    }
    openBrowserPrint(labels, undefined, preOpenedWindowsRef, toast);
  }
}
