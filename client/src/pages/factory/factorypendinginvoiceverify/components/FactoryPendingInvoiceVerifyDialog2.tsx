import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RotateCcw } from "lucide-react";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

export function FactoryPendingInvoiceVerifyDialog2({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { showReturnDialog, setShowReturnDialog, returnToLoadingMutation } = model;
  return (
    <Dialog open={showReturnDialog} onOpenChange={setShowReturnDialog}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("factory-sales.returnToLoading")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("factory-sales.thisWillReturnThe")}</p>
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" onClick={() => setShowReturnDialog(false)} data-testid="button-cancel-return">
              {t("factory-sales.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                returnToLoadingMutation.mutate();
                setShowReturnDialog(false);
              }}
              disabled={returnToLoadingMutation.isPending}
              data-testid="button-confirm-return"
            >
              <RotateCcw className="me-2 h-4 w-4" />
              {t("factory-sales.confirmReturn")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
