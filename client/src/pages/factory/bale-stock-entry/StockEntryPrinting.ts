import { warmLabelPrintIntent } from "@/lib/baleLabelWarmup";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { requiresColorLabelPrinting } from "@/lib/labelPrintBranding";
import { getErrorDetails } from "@shared/errorUtils";
import { type A4DesignColor, type LabelData } from "@/lib/labelHtml";
import { printLabelSheets } from "@/lib/labelPrintWindows";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import { buildZplBatch } from "@/lib/zplBuilder";
import type { FactoryBaleProduct } from "@shared/schema";
import type { useToast } from "@/hooks/use-toast";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

interface PrintBale {
  id: number;
  productId: number;
  referenceNumber: string;
  articleCode?: string | null;
  productName?: string | null;
  weightKg: string;
  /** Server-determined physical sticker quantity for this newly created bale. */
  stickerCopies?: 1 | 2;
  logoId?: number | null;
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
  preOpenedWindowsRef: React.MutableRefObject<{ a4: Window | null; sticker: Window | null } | null>,
  toast: ToastFn,
  reviewSticker = false
) => {
  const preOpened = preOpenedWindowsRef.current;
  preOpenedWindowsRef.current = null;
  printLabelSheets(labels, undefined, { preOpened, toast, reviewSticker });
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
    // The references are now server-issued; prepare their exact images while
    // the authoritative priority/audit request is still in flight.
    warmLabelPrintIntent(bales);
    const printPayload = printPayloadForPrintLabels({ bales, cart });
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
      const logoId = resolvePrintLogo(bale, cartItem, selectedLogoId);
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
        ...(bale.stickerCopies === 2 ? { stickerCopies: 2 as const } : {}),
        ...(defaultLogo ? { defaultLogo } : {}),
        ...(logoId ? { customerLogoUrl: erpEndpoints.customerLogoImage(logoId) } : {}),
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
    toast({
      title: factoryProductionText("factory-production.printError"),
      description: getErrorDetails(error).message,
      variant: "destructive",
    });
  }
};

async function sendPreparedLabels(
  labels: LabelData[],
  toast: ToastFn,
  preOpenedWindowsRef: Parameters<typeof printLabels>[6]
) {
  if (isZebraMode() && !requiresColorLabelPrinting(labels)) {
    let started = false;
    try {
      await printRawZpl(buildZplBatch(labels, true), undefined, () => {
        started = true;
      });
      toast({ title: factoryProductionText("factory-production.labelsSentToZebra") });
      if (preOpenedWindowsRef.current) {
        if (preOpenedWindowsRef.current.a4) preOpenedWindowsRef.current.a4.close();
        if (preOpenedWindowsRef.current.sticker) preOpenedWindowsRef.current.sticker.close();
        preOpenedWindowsRef.current = null;
      }
    } catch {
      openBrowserPrint(labels, preOpenedWindowsRef, toast, started);
    }
  } else {
    if (isZebraMode()) {
      toast({
        title: factoryProductionText("factory-production.colorLabelsUseBrowser"),
        description: factoryProductionText("factory-production.zebraRawIsMonochrome"),
      });
    }
    openBrowserPrint(labels, preOpenedWindowsRef, toast);
  }
}

function printPayloadForPrintLabels({ bales, cart }: { bales: PrintBale[]; cart: PrintCartItem[] }) {
  return {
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
}

function resolvePrintLogo(bale: PrintBale, cartItem: PrintCartItem | undefined, selectedLogoId: number | null) {
  return bale.logoId ?? (cartItem?.overrideLogoId || selectedLogoId);
}
