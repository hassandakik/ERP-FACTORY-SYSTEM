import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useSaveAction } from "@/hooks/use-save-action";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { apiRequest } from "@/lib/queryClient";
import type { InsuranceImportPreview } from "./types";

/** Saves the members and monthly amounts of a checked insurance workbook. */
export function useInsuranceImportApply(preview: InsuranceImportPreview | null, onSaved: () => void) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  return useSaveAction({
    mutationFn: async () => {
      if (!preview || preview.errors.length > 0 || preview.rows.length === 0) {
        throw new Error(t("factory-staff.fixWorkbookErrorsBefore"));
      }
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("POST", erpEndpoints.applyInsuranceImport, { rows: preview.rows });
      return response.json();
    },
    invalidate: [[erpEndpoints.insuranceMembers]],
    success: (result) => ({
      title: t("factory-staff.insuranceWorkbookImported"),
      description: t("factory-staff.memberSCreatedUpdated", {
        createdMembers: String(result.createdMembers),
        updatedMembers: String(result.updatedMembers),
        monthlyAmountsUpserted: String(result.monthlyAmountsUpserted),
      }),
    }),
    onSaved,
    errorTitle: t("factory-staff.importFailed"),
  });
}
