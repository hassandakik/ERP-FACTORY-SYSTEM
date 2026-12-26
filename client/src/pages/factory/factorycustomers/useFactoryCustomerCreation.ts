// Extracted from ./useFactoryCustomersState.ts
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useCreateMutation(
  toast: ReturnType<typeof useToast>["toast"],
  setIsCreateOpen: React.Dispatch<React.SetStateAction<boolean>>,
  resetForm: () => void
) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return useRecordChangeMutation({
    mutationFn: async (data: {
      legalName: string;
      phone?: string;
      openingBalance?: string;
      openingBalanceSide?: string;
      paymentTermsDays?: number;
    }) => {
      return await factoryApiRequest("POST", API.factory.customers.path, data);
    },
    onSuccess: () => {
      toast({ title: t("factory-sales.created"), description: t("factory-sales.customerCreated") });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      setIsCreateOpen(false);
      resetForm();
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });
}
