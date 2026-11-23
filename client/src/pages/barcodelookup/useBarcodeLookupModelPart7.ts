// Extracted from ./useBarcodeLookupModel.tsx
import { useMutation } from "@tanstack/react-query";
import type { ReferenceLookupResult } from "./types";
import { isGloballyHandledError, readError } from "./useBarcodeLookupModelPart3";
import type { useBarcodeLookupModelPart5 } from "./useBarcodeLookupModelPart5";

export function useBarcodeLookupModelPart7({
  modeApiRequest,
  setSwapPreview,
  toast,
  swapRef,
}: Pick<ReturnType<typeof useBarcodeLookupModelPart5>, "modeApiRequest" | "setSwapPreview" | "toast" | "swapRef">) {
  const swapPreviewMutation = useMutation({
    mutationFn: async (ref: string): Promise<ReferenceLookupResult> => {
      const response = await modeApiRequest("GET", `/api/lookup/reference/${encodeURIComponent(ref.trim())}`);
      if (!response.ok) throw await readError(response, "Bale not found");
      return (await response.json()) as ReferenceLookupResult;
    },
    onSuccess: (data) => {
      const bale = data.baleInfo;
      if (!bale) {
        setSwapPreview(null);
        toast({ title: "Lookup Failed", description: "Bale not found", variant: "destructive" });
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
        title: "Lookup Failed",
        description: error instanceof Error ? error.message : "Request failed",
        variant: "destructive",
      });
    },
  });
  return { swapPreviewMutation };
}
