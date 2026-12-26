// Extracted from ./ContainerDialogs.tsx
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useAdminOverride } from "@/hooks/use-admin-override";
import type { ContainerWithSupplier } from "./otwHelpers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { saveErrorToast } from "@/lib/saveErrorToast";

export interface BulkDeleteDialogProps {
  open: boolean;
  selectedIds: Set<number>;
  onClose: () => void;
  onDeleted: () => void;
}

interface SingleDeleteDialogProps {
  containerId: number | null;
  onClose: () => void;
}

export function SingleDeleteDialog({ containerId, onClose }: SingleDeleteDialogProps) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { toast } = useToast();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await factoryApiRequest("DELETE", `/api/factory/containers/${id}`);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
      toast({ title: t("factory-containers.deleted"), description: t("factory-containers.containerRemoved") });
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.deleteFailed2") }),
  });

  return (
    <>
      <Dialog
        open={containerId !== null}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              {t("factory-containers.deleteContainer2")}
            </DialogTitle>
            <DialogDescription>{t("factory-containers.thisWillPermanentlyDelete")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={onClose} disabled={deleteMutation.isPending}>
              {t("factory-containers.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() =>
                wrapAdminAction(() => {
                  if (containerId !== null) deleteMutation.mutate(containerId);
                }, t("factory-containers.deleteContainer3"))
              }
              data-testid="button-confirm-delete-container"
            >
              {deleteMutation.isPending ? t("factory-containers.deleting") : t("factory-containers.deleteContainer3")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

export interface ReverseOffloadDialogProps {
  container: ContainerWithSupplier | null;
  onClose: () => void;
}
