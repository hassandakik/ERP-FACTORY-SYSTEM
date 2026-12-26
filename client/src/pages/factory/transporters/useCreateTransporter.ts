import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { API } from "./FactoryTransportersPaymentDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";
export function useCreateTransporter(onClose: () => void) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const create = useMutation({
    mutationFn: (input: { name: string; phone: string; notes: string }) => apiRequest("POST", API, input),
    onSuccess: () => {
      toast({ title: t("factory-loading.transporterCreated") });
      void queryClient.invalidateQueries({ queryKey: [API] });

      onClose();
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.saveFailed") }),
  });

  return create;
}
