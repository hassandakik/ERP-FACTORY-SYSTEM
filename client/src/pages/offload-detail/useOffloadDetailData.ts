// Extracted from ./OffloadDetail.tsx
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { getSupplierReturnsCopy } from "@/i18n/supplierReturnsTranslations";
import { useParams, useLocation } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { type OffloadDetailData } from "./OffloadDetailChargeRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";
import { useSaveAction } from "@/hooks/use-save-action";

export function useOffloadDetailData() {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  const { language } = useApplicationLanguage();
  const copy = getSupplierReturnsCopy(language);
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const handleBack = useBackToParent();
  useEscapeToParent();
  const id = params.id;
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

  const toggleOptionalMutation = useSaveAction({
    // The button states its intent (Suspend → optional, Restore → active) rather
    // than asking the server to flip whatever it currently holds. That is what
    // lets a retransmitted click be recognized as the same request: the payload
    // is identical, so the fetch guard reuses one clientRequestId and the server
    // replays the committed outcome instead of toggling back.
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/offloads/${id}/toggle-optional`, { optional: !offload?.optional });
      return res.json();
    },
    invalidate: [[`/api/offloads/${id}`]],
    success: (data) => ({
      title: data.optional ? t("offload-detail.offloadSuspended") : t("offload-detail.offloadRestored"),
      description: data.message,
    }),
    errorTitle: t("offload-detail.updateFailed"),
  });
  return { copy, navigate, handleBack, id, recordChanges, offload, isLoading, isError, error, toggleOptionalMutation };
}
