// Extracted from ./FactoryWorkerDetailView.tsx
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { useFactoryWorkerDetailModel } from "./useFactoryWorkerDetailModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export interface FactoryWorkerDetailModelProps {
  model: ReturnType<typeof useFactoryWorkerDetailModel>;
}

export function FactoryWorkerDeleteDocumentDialog({ model }: { model: FactoryWorkerDetailModelProps["model"] }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Dialog
      open={model.pendingDeleteDocId !== null}
      onOpenChange={(open) => {
        if (!open) model.setPendingDeleteDocId(null);
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("factory-staff.deleteDocument")}</DialogTitle>
          <DialogDescription>{t("factory-staff.thisWillPermanentlyRemove")}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => model.setPendingDeleteDocId(null)}
            disabled={model.deleteDocMutation.isPending}
          >
            {t("factory-staff.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={model.deleteDocMutation.isPending}
            onClick={() =>
              model.wrapAdminAction(() => {
                if (model.pendingDeleteDocId !== null) {
                  model.deleteDocMutation.mutate(model.pendingDeleteDocId);
                  model.setPendingDeleteDocId(null);
                }
              }, t("factory-staff.deleteDocument2"))
            }
            data-testid="button-confirm-delete-doc"
          >
            {model.deleteDocMutation.isPending ? t("factory-staff.deleting") : t("factory-staff.deleteDocument2")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
