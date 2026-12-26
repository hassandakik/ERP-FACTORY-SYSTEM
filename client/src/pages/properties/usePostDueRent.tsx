// Extracted from ./usePropertyRentalPageState.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { usePropertyRentalPageUiState } from "./usePropertyRentalPageUiState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog } from "@/i18n/catalog/properties";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function usePostDueRent(apiBase: string, toast: ReturnType<typeof usePropertyRentalPageUiState>["toast"]) {
  const { t } = useModuleTranslation(propertiesCatalog);
  const postDue = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", apiBase + "/accruals/post-due");
      return (await res.json()) as {
        accrued: number;
        scheduledPaymentsPosted: number;
        scheduledPaymentsFailed: number;
        skipped: unknown[];
      };
    },
    onSuccess: (result) => {
      const hasFailures = result.scheduledPaymentsFailed > 0;
      toast({
        title: hasFailures ? t("properties.someScheduledRentPayments") : t("properties.dueRentPostingCompleted"),
        description: t("properties.rowsAccruedScheduledPayments", {
          accrued: String(result.accrued),
          scheduledPaymentsPosted: String(result.scheduledPaymentsPosted),
          scheduledPaymentsFailed: String(result.scheduledPaymentsFailed),
          count: String(result.skipped.length),
        }),
        variant: hasFailures ? "destructive" : "default",
      });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments/scheduled"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
    },
    onError: saveErrorToast(toast, { title: t("properties.couldNotPostDue") }),
  });
  return postDue;
}

export function useRunMonthlyRent(apiBase: string) {
  const { t } = useModuleTranslation(propertiesCatalog);
  return useSaveAction({
    mutationFn: () => apiRequest("POST", apiBase + "/run-monthly"),
    invalidate: [[apiBase + "/units"]],
    success: t("properties.monthlyLedgerUpdated"),
    errorTitle: t("properties.updateFailed"),
  });
}
