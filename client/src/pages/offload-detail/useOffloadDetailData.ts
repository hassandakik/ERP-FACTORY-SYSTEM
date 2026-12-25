// Extracted from ./OffloadDetail.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { getSupplierReturnsCopy } from "@/i18n/supplierReturnsTranslations";
import { useParams, useLocation } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { type OffloadDetailData } from "./OffloadDetailChargeRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";

export function useOffloadDetailData() {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  const { language } = useApplicationLanguage();
  const copy = getSupplierReturnsCopy(language);
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const handleBack = useBackToParent();
  useEscapeToParent();
  const id = params.id;
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  const {
    data: offload,
    isLoading,
    isError,
    error,
  } = useQuery<OffloadDetailData>({
    queryKey: [`/api/offloads/${id}`],
    enabled: !!id,
    ...(id?.startsWith("-") ? { staleTime: 0, refetchOnWindowFocus: "always" as const } : {}),
  });

  const toggleOptionalMutation = useMutation({
    // The button states its intent (Suspend → optional, Restore → active) rather
    // than asking the server to flip whatever it currently holds. That is what
    // lets a retransmitted click be recognized as the same request: the payload
    // is identical, so the fetch guard reuses one clientRequestId and the server
    // replays the committed outcome instead of toggling back.
    mutationFn: () => apiRequest("POST", `/api/offloads/${id}/toggle-optional`, { optional: !offload?.optional }),
    onSuccess: async (res) => {
      const data = await res.json();
      void queryClient.invalidateQueries({ queryKey: [`/api/offloads/${id}`] });
      toast({
        title: data.optional ? t("offload-detail.offloadSuspended") : t("offload-detail.offloadRestored"),
        description: data.message,
      });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: t("offload-detail.updateFailed"), description: err.message, variant: "destructive" });
    },
  });
  return { copy, navigate, handleBack, id, recordChanges, offload, isLoading, isError, error, toggleOptionalMutation };
}
