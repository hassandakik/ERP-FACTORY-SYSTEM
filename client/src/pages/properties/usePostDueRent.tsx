// Extracted from ./usePropertyRentalPageState.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog } from "@/i18n/catalog/properties";

export function usePostDueRent(apiBase: string) {
  const { t } = useModuleTranslation(propertiesCatalog);
  const postDue = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", apiBase + "/accruals/post-due");
      return (await res.json()) as {
        accrued: number;
        scheduledPaymentsPosted: number;
        scheduledPaymentsFailed: number;
        skipped: unknown[];
      };
    },
    invalidate: [[apiBase + "/units"], [apiBase + "/payments/scheduled"], [apiBase + "/payments"]],
    success: (result) => ({
      title:
        result.scheduledPaymentsFailed > 0
          ? t("properties.someScheduledRentPayments")
          : t("properties.dueRentPostingCompleted"),
      description: t("properties.rowsAccruedScheduledPayments", {
        accrued: String(result.accrued),
        scheduledPaymentsPosted: String(result.scheduledPaymentsPosted),
        scheduledPaymentsFailed: String(result.scheduledPaymentsFailed),
        count: String(result.skipped.length),
      }),
      variant: result.scheduledPaymentsFailed > 0 ? "destructive" : "default",
    }),
    errorTitle: t("properties.couldNotPostDue"),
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
