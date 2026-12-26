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

export function BalesHistoryDialog2({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const { wrapAdminAction, repackConfirm, setRepackConfirm, repackBale } = model;
  return (
    <Dialog open={repackConfirm !== null} onOpenChange={() => setRepackConfirm(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("factory-stock.repackBale2")}</DialogTitle>
          <DialogDescription>
            {repackConfirm && (
              <>
                {tNode("factory-stock.repackBaleThisWill", {
                  referenceNumber: (
                    <span className="font-mono font-semibold">{repackConfirm.bale.referenceNumber}</span>
                  ),
                  name: repackConfirm.product?.name || repackConfirm.bale.productName || t("factory-stock.unknown"),
                })}
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setRepackConfirm(null)} data-testid="button-cancel-repack">
            {t("factory-stock.cancel")}
          </Button>
          <Button
            onClick={() =>
              wrapAdminAction(
                () => repackConfirm && repackBale.mutate(repackConfirm.bale.id),
                t("factory-stock.repackBale2")
              )
            }
            disabled={repackBale.isPending}
            data-testid="button-confirm-repack"
          >
            {repackBale.isPending ? t("factory-stock.repacking") : t("factory-stock.repack")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
