/** Removing deleted items for good, one at a time or several together. */
import { API } from "@/lib/api/endpoints";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { RequestDelegate } from "@/lib/factoryApiHelpers";
import type { useToast } from "@/hooks/use-toast";
import type { ClientErrorLike } from "@/lib/clientError";
import type { DeletedItem } from "./useDeletedItemsStateModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { deletedItemsCatalog } from "@/i18n/catalog/deleted-items";

export function usePermanentDeleteMutation(
  modeApiRequest: RequestDelegate,
  toast: ReturnType<typeof useToast>["toast"],
  setConfirmDialog: React.Dispatch<
    React.SetStateAction<{ open: boolean; action: "restore" | "delete"; item: DeletedItem | null }>
  >
) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return useMutation({
    mutationFn: async ({ type, id }: { type: string; id: number }) => {
      return modeApiRequest("DELETE", `${API.deletedItems.root.path}/${type}/${id}/permanent`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.deletedItems.root.path] });
      toast({
        title: t("deleted-items.permanentlyDeleted"),
        description: t("deleted-items.itemPermanently"),
        variant: "destructive",
      });
      setConfirmDialog({ open: false, action: "delete", item: null });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: t("deleted-items.deleteFailed"),
        description: error.message || t("deleted-items.failedPermanently"),
        variant: "destructive",
      });
    },
  });
}

export function useBulkDeleteMutation(
  modeApiRequest: RequestDelegate,
  toast: ReturnType<typeof useToast>["toast"],
  onDeleted: () => void
) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return useMutation({
    mutationFn: async (itemsToDelete: { type: string; id: number }[]) => {
      await Promise.all(
        itemsToDelete.map(({ type, id }) =>
          modeApiRequest("DELETE", `${API.deletedItems.root.path}/${type}/${id}/permanent`)
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.deletedItems.root.path] });
      onDeleted();
      toast({
        title: t("deleted-items.permanentlyDeleted"),
        description: t("deleted-items.allSelectedItems"),
        variant: "destructive",
      });
    },
    onError: (error: ClientErrorLike) => {
      // Some of them may be gone already.
      void queryClient.invalidateQueries({ queryKey: [API.deletedItems.root.path] });
      if (error?._handledGlobally) return;
      toast({
        title: t("deleted-items.deleteFailed"),
        description: error.message || t("deleted-items.failedDeleteSome"),
        variant: "destructive",
      });
    },
  });
}
