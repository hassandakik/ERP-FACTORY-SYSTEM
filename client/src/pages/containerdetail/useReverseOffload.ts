/** Reversing the container's offload from its page, and saying what that did to the POS sales of its stock. */
import { useSaveAction } from "@/hooks/use-save-action";
import { containersCatalog } from "@/i18n/catalog/containers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { apiRequest } from "@/lib/queryClient";
import { heldOffloadSalesOf, reversedOffloadDescription } from "./reversedOffloadSalesText";
import type { useContainerDetailDataState } from "./useContainerDetailDataState";

type ContainerPage = Pick<
  ReturnType<typeof useContainerDetailDataState>,
  "recordChanges" | "containerId" | "selectedCompany" | "toast"
>;

export function useReverseOffload(page: ContainerPage) {
  const { t } = useModuleTranslation(containersCatalog);
  return useSaveAction({
    mutationFn: async (id: number) => {
      if (!page.recordChanges.allowed) throw new Error(page.recordChanges.reason ?? "");
      const response = await apiRequest("POST", `/api/containers/${id}/reverse-offload`, {});
      return heldOffloadSalesOf(await response.json());
    },
    invalidate: [[`/api/containers/${page.containerId}`], ["/api/containers/active", page.selectedCompany?.id]],
    onSaved: (held) => {
      page.toast({ title: t("containers.offloadReversed"), description: reversedOffloadDescription(held) });
    },
    errorTitle: t("containers.reverseFailed"),
    errorFallback: t("containers.failedReverseOffload"),
  });
}
