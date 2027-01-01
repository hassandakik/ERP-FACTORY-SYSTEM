// Extracted from ./useBarcodeLookupModel.tsx
import type { ReferenceLookupResult } from "./types";
import { readError } from "./useBarcodeLookupScanActions";
import type { useBarcodeLookupState } from "./useBarcodeLookupState";
import { errorToast } from "@/lib/errorToast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog, barcodelookupText } from "@/i18n/catalog/barcodelookup";
import { useSaveAction } from "@/hooks/use-save-action";
import { isHandledGlobally } from "@/lib/saveErrorToast";

export function useBarcodeSwapPreview({
  modeApiRequest,
  setSwapPreview,
  toast,
  swapRef,
}: Pick<ReturnType<typeof useBarcodeLookupState>, "modeApiRequest" | "setSwapPreview" | "toast"> & {
  swapRef: string;
}) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const swapPreviewMutation = useSaveAction({
    mutationFn: async (ref: string): Promise<ReferenceLookupResult> => {
      const response = await modeApiRequest("GET", `/api/lookup/reference/${encodeURIComponent(ref.trim())}`);
      if (!response.ok) throw await readError(response, barcodelookupText("barcodelookup.baleNotFound"));
      return (await response.json()) as ReferenceLookupResult;
    },
    onSaved: (data) => {
      const bale = data.baleInfo;
      if (!bale) {
        setSwapPreview(null);
        toast(errorToast(t("barcodelookup.lookupFailed"), t("barcodelookup.baleNotFound")));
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
    errorTitle: t("barcodelookup.lookupFailed"),
    errorFallback: t("barcodelookup.requestFailed"),
    onFailed: (error) => {
      if (isHandledGlobally(error)) return;
      setSwapPreview(null);
    },
  });
  return { swapPreviewMutation };
}
