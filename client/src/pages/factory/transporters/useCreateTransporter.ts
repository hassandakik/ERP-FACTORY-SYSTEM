import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./FactoryTransportersPaymentDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
export function useCreateTransporter(onClose: () => void) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const create = useSaveAction({
    mutationFn: (input: { name: string; phone: string; notes: string }) => apiRequest("POST", API, input),
    invalidate: [[API]],
    success: t("factory-loading.transporterCreated"),
    onSaved: () => {
      onClose();
    },
    errorTitle: t("factory-loading.saveFailed"),
  });

  return create;
}
