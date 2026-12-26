import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFactoryWasteState } from "./useFactoryWasteState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function DeleteWasteEntryDialog({
  pendingDeleteId,
  setPendingDeleteId,
  deleteMutation,
}: Pick<ReturnType<typeof useFactoryWasteState>, "deleteMutation" | "pendingDeleteId" | "setPendingDeleteId">) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Dialog
      open={pendingDeleteId !== null}
      onOpenChange={(open) => {
        if (!open) setPendingDeleteId(null);
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4" />
            {t("factory-raw.deleteWasteEntry")}
          </DialogTitle>
          <DialogDescription>{t("factory-raw.thisWillPermanentlyRemove")}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setPendingDeleteId(null)} disabled={deleteMutation.isPending}>
            {t("factory-raw.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={deleteMutation.isPending}
            onClick={() => {
              if (pendingDeleteId !== null) deleteMutation.mutate(pendingDeleteId);
            }}
            data-testid="button-confirm-delete-waste"
          >
            {deleteMutation.isPending ? t("factory-raw.deleting") : t("factory-raw.deleteEntry")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
