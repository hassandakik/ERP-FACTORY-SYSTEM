/** Removing deleted items for good, one at a time or several together. */
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import type { RequestDelegate } from "@/lib/factoryApiHelpers";
import type { DeletedItem } from "./useDeletedItemsStateModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { deletedItemsCatalog } from "@/i18n/catalog/deleted-items";
import { useSaveAction } from "@/hooks/use-save-action";

export function usePermanentDeleteMutation(
  modeApiRequest: RequestDelegate,
  setConfirmDialog: React.Dispatch<
    React.SetStateAction<{ open: boolean; action: "restore" | "delete"; item: DeletedItem | null }>
  >
) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return useSaveAction({
    mutationFn: async ({ type, id }: { type: string; id: number }) => {
      return modeApiRequest("DELETE", `${API.deletedItems.root.path}/${type}/${id}/permanent`);
    },
    invalidate: [[API.deletedItems.root.path]],
    success: {
      title: t("deleted-items.permanentlyDeleted"),
      description: t("deleted-items.itemPermanently"),
      variant: "destructive",
    },
    onSaved: () => setConfirmDialog({ open: false, action: "delete", item: null }),
    errorTitle: t("deleted-items.deleteFailed"),
    errorFallback: t("deleted-items.failedPermanently"),
  });
}

export function useBulkDeleteMutation(modeApiRequest: RequestDelegate, onDeleted: () => void) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return useSaveAction({
    mutationFn: async (itemsToDelete: { type: string; id: number }[]) => {
      await Promise.all(
        itemsToDelete.map(({ type, id }) =>
          modeApiRequest("DELETE", `${API.deletedItems.root.path}/${type}/${id}/permanent`)
        )
      );
    },
    invalidate: [[API.deletedItems.root.path]],
    success: {
      title: t("deleted-items.permanentlyDeleted"),
      description: t("deleted-items.allSelectedItems"),
      variant: "destructive",
    },
    onSaved: () => onDeleted(),
    errorTitle: t("deleted-items.deleteFailed"),
    errorFallback: t("deleted-items.failedDeleteSome"),
    onFailed: () => {
      // Some of them may be gone already.
      void queryClient.invalidateQueries({ queryKey: [API.deletedItems.root.path] });
    },
  });
}
