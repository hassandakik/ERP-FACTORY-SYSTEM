import type { Dispatch, SetStateAction } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { payrollRunPath } from "@/lib/api/payrollRunPaths";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
import type { PayrollRun } from "./types";

export function useAdvanceReview(setRun: Dispatch<SetStateAction<PayrollRun | null>>) {
  const { t } = useModuleTranslation(payrollCatalog);
  return useSaveAction({
    mutationFn: async (draft: PayrollRun): Promise<PayrollRun> => {
      const response = await apiRequest("PATCH", payrollRunPath(draft.id), { action: "preview-advances" });
      const review = await response.json();
      if (!response.ok || !review.advanceReview) throw new Error(review.message || t("payroll.updateFailed"));
      return review;
    },
    onSaved: (review, draft) => setRun((current) => (current === draft ? { ...draft, ...review } : current)),
    errorTitle: t("payroll.updateFailed"),
  });
}
