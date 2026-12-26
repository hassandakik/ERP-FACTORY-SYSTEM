// Extracted from ./useBarcodeLookupModel.tsx
import { useMutation } from "@tanstack/react-query";
import type { ReferenceLookupResult } from "./types";
import { isGloballyHandledError, readError } from "./useBarcodeLookupScanActions";
import type { useBarcodeLookupState } from "./useBarcodeLookupState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog, barcodelookupText } from "@/i18n/catalog/barcodelookup";

export function useBarcodeSwapPreview({
  modeApiRequest,
  setSwapPreview,
  toast,
  swapRef,
}: Pick<ReturnType<typeof useBarcodeLookupState>, "modeApiRequest" | "setSwapPreview" | "toast" | "swapRef">) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const swapPreviewMutation = useMutation({
    mutationFn: async (ref: string): Promise<ReferenceLookupResult> => {
      const response = await modeApiRequest("GET", `/api/lookup/reference/${encodeURIComponent(ref.trim())}`);
      if (!response.ok) throw await readError(response, barcodelookupText("barcodelookup.baleNotFound"));
      return (await response.json()) as ReferenceLookupResult;
    },
    onSuccess: (data) => {
      const bale = data.baleInfo;
      if (!bale) {
        setSwapPreview(null);
        toast({
          title: t("barcodelookup.lookupFailed"),
          description: t("barcodelookup.baleNotFound"),
          variant: "destructive",
        });
        return;
      }
      setSwapPreview({
        referenceNumber: data.labelPrint?.referenceNumber || swapRef.trim(),
        productName: bale.productName,
        weightKg: bale.weightKg,
        status: bale.status,
        articleCode: data.labelPrint?.articleCode ?? null,
      });
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      setSwapPreview(null);
      toast({
        title: t("barcodelookup.lookupFailed"),
        description: error instanceof Error ? error.message : t("barcodelookup.requestFailed"),
        variant: "destructive",
      });
    },
  });
  return { swapPreviewMutation };
}
