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
  preOpenedWindowsRef: React.MutableRefObject<{ a4: Window | null; sticker: Window | null } | null>
) => {
  // Kick off banner prefetch now (user has clicked Print) so high-res images
  // are ready by the time the print window tries to render them.
  prefetchBannersForPrint();
  const paperFormat = getPaperFormat();
  // All received bales need their full-size label, even when using the
  // ordinary HMD banner rather than a custom design or customer logo.
  const labelsForA4 = labels;

  const preOpened = preOpenedWindowsRef.current;
  preOpenedWindowsRef.current = null;

  if (labelsForA4.length > 0) {
    const labelHtml =
      paperFormat === "A5" ? generateA5LabelsHtml(labelsForA4) : generateCombinedLabelsHtml(labelsForA4, designColor);
    const a4Window = preOpened?.a4 && !preOpened.a4.closed ? preOpened.a4 : window.open("", "_blank");
    if (a4Window) {
      a4Window.document.write(labelHtml);
      a4Window.document.close();
      a4Window.focus();
      printWhenImagesLoad(a4Window, 200);
    }
  } else {
    if (preOpened?.a4 && !preOpened.a4.closed) preOpened.a4.close();
  }

  const stickerWindow = preOpened?.sticker && !preOpened.sticker.closed ? preOpened.sticker : window.open("", "_blank");
  if (stickerWindow) {
    stickerWindow.document.write(generateStickerLabelsHtml(labels));
    stickerWindow.document.close();
    stickerWindow.focus();
    printWhenImagesLoad(stickerWindow, 300);
  }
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
      if (!response.ok) throw new Error("Could not prepare bale label print");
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
      const hasLogo = cartItem?.overrideLogoId || selectedLogoId;
      const assignment = assignmentMap.get(bale.id);
      const effectiveColor: A4DesignColor | null = hasLogo
        ? null
        : (product?.labelDesignColor as A4DesignColor | null | undefined) || null;
      return {
        referenceNumber: bale.referenceNumber,
        articleCode: bale.articleCode || cartItem?.product.articleCode || cartItem?.product.code || "",
        pieces: 1,
        approxWeightKg: bale.weightKg || "0",
        productName: bale.productName || "",
        ...(defaultLogo ? { defaultLogo } : {}),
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

    // Color HMD lettering requires color printing; monochrome Zebra ZPL cannot reproduce it.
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

function printWhenImagesLoad(target: Window, delay: number) {
  const imgs = target.document.images;
  let loaded = 0;
  const total = imgs.length;
  const tryPrint = () => {
    loaded++;
    if (loaded >= total) setTimeout(() => target.print(), delay);
  };
  if (total === 0) {
    setTimeout(() => target.print(), delay);
  } else {
    for (let i = 0; i < total; i++) {
      if (imgs[i].complete) tryPrint();
      else imgs[i].onload = imgs[i].onerror = tryPrint;
    }
  }
}

async function sendPreparedLabels(
  labels: LabelData[],
  toast: ToastFn,
  preOpenedWindowsRef: Parameters<typeof printLabels>[6]
) {
  if (isZebraMode() && !labels.some((label) => label.priorityColor)) {
    try {
      await printRawZpl(buildZplBatch(labels, true));
      toast({ title: "Labels sent to Zebra printer" });
      if (preOpenedWindowsRef.current) {
        if (preOpenedWindowsRef.current.a4) preOpenedWindowsRef.current.a4.close();
        if (preOpenedWindowsRef.current.sticker) preOpenedWindowsRef.current.sticker.close();
        preOpenedWindowsRef.current = null;
      }
    } catch {
      openBrowserPrint(labels, undefined, preOpenedWindowsRef);
    }
  } else {
    if (isZebraMode()) {
      toast({
        title: "Priority labels need a color printer",
        description:
          "Bales assigned to a priority loading print through the browser so the priority color box is kept.",
      });
    }
    openBrowserPrint(labels, undefined, preOpenedWindowsRef);
  }
}
