import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { useBalesHistoryModel } from "../useBalesHistoryModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type Model = ReturnType<typeof useBalesHistoryModel>;

export function BalesHistoryDialog1({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { deleteConfirm, setDeleteConfirm, deleteBale } = model;
  return (
    <Dialog open={deleteConfirm !== null} onOpenChange={() => setDeleteConfirm(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("factory-stock.deleteBale")}</DialogTitle>
          <DialogDescription>{t("factory-stock.areYouSureYou")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteConfirm(null)} data-testid="button-cancel-delete">
            {t("factory-stock.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => deleteConfirm && deleteBale.mutate(deleteConfirm)}
            disabled={deleteBale.isPending}
            data-testid="button-confirm-delete"
          >
            {deleteBale.isPending ? t("factory-stock.deleting") : t("factory-stock.delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
