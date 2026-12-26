import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export function useContainerNumberEdit() {
  const { t } = useModuleTranslation(containersCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  const [editingNumberId, setEditingNumberId] = useState<number | null>(null);
  const [editingNumberValue, setEditingNumberValue] = useState("");

  const editContainerNumberMutation = useSaveAction({
    mutationFn: async ({ id, containerNumber }: { id: number; containerNumber: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/containers/${id}/number`, { containerNumber });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message);
      }
      return res.json();
    },
    invalidate: [["/api/containers/active"], ["/api/containers/sold"]],
    success: { title: t("containers.updated"), description: t("containers.containerNumber") },
    onSaved: () => {
      setEditingNumberId(null);
      setEditingNumberValue("");
    },
    errorTitle: t("containers.updateFailed"),
  });

  return {
    editingNumberId,
    setEditingNumberId,
    editingNumberValue,
    setEditingNumberValue,
    editContainerNumberMutation,
    canChangeExistingRecords: recordChanges.allowed,
  };
}
