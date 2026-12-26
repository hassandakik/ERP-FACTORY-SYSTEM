import type { BaleRow } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
import { Undo2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { useBalesHistoryModel } from "../useBalesHistoryModel";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type Model = ReturnType<typeof useBalesHistoryModel>;

export function BalesHistoryDialog5({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const {
    wrapAdminAction,
    returnToStockBale,
    setReturnToStockBale,
    returnToStockOrderInfo,
    orderInfoLoading,
    returnToStockMutation,
    recordChangeReason,
  } = model;
  const renderButton = () => (
    <Button
      disabled={
        !!recordChangeReason ||
        returnToStockMutation.isPending ||
        orderInfoLoading ||
        returnToStockOrderInfo?.totalBalesInOrder <= 1
      }
      title={recordChangeReason ?? undefined}
      onClick={() => {
        if (!returnToStockBale) return;
        const isFinalized = returnToStockOrderInfo?.status === "FINALIZED";
        const doIt = () => returnToStockMutation.mutate(returnToStockBale.bale.id);
        if (isFinalized) {
          wrapAdminAction(doIt, t("factory-stock.returnBaleToStock2"));
        } else {
          doIt();
        }
      }}
      data-testid="button-confirm-return-to-stock"
    >
      {returnToStockMutation.isPending ? t("factory-stock.processing") : t("factory-stock.returnToStock")}
    </Button>
  );
  return (
    <Dialog
      open={!!returnToStockBale}
      onOpenChange={(open) => {
        if (!open) setReturnToStockBale(null);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Undo2 className="h-5 w-5 text-blue-500" />
            {t("factory-stock.returnBaleToStock3")}
          </DialogTitle>
          <BaleKgSection returnToStockBale={returnToStockBale} />
        </DialogHeader>

        <div className="space-y-3 py-1">
          {orderInfoLoading ? (
            <div className="text-sm text-muted-foreground py-2">{t("factory-stock.loadingOrderDetails")}</div>
          ) : returnToStockOrderInfo ? (
            <>
              <div className="rounded-md border p-3 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("factory-stock.orderStatus")}</span>
                  <Badge variant="secondary" className="text-xs">
                    {returnToStockOrderInfo.status}
                  </Badge>
                </div>
                {returnToStockOrderInfo.invoiceNumber && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("factory-stock.invoice")}</span>
                    <span className="font-mono font-semibold">{returnToStockOrderInfo.invoiceNumber}</span>
                  </div>
                )}
                {returnToStockOrderInfo.customerName && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("factory-stock.customer")}</span>
                    <span>{returnToStockOrderInfo.customerName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("factory-stock.currentTotal")}</span>
                  <span className="font-mono">
                    $
                    {formatNumber(parseFloat(returnToStockOrderInfo.grandTotal || "0"), {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("factory-stock.balesInOrder")}</span>
                  <span>{returnToStockOrderInfo.totalBalesInOrder}</span>
                </div>
              </div>

              {returnToStockOrderInfo.totalBalesInOrder <= 1 && (
                <div className="flex items-start gap-2 p-3 rounded-md bg-destructive/10 text-destructive text-sm">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <p>{t("factory-stock.thisIsTheLast")}</p>
                </div>
              )}

              {returnToStockOrderInfo.status === "FINALIZED" && returnToStockOrderInfo.totalBalesInOrder > 1 && (
                <div className="flex items-start gap-2 p-3 rounded-md bg-warning-soft text-warning-soft-foreground text-sm">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <p>
                    {tNode("factory-stock.thisOrderIsRemoving", {
                      strong: <strong>{t("factory-stock.finalized2")}</strong>,
                      invoiceNumber: <strong>{returnToStockOrderInfo.invoiceNumber}</strong>,
                    })}
                  </p>
                </div>
              )}

              {!["FINALIZED"].includes(returnToStockOrderInfo.status) &&
                returnToStockOrderInfo.totalBalesInOrder > 1 && (
                  <p className="text-sm text-muted-foreground">{t("factory-stock.theBaleWillBe")}</p>
                )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t("factory-stock.noOrderLinkedTo")}</p>
          )}
        </div>
        {recordChangeReason && (
          <p className="text-sm text-muted-foreground" data-testid="text-return-to-stock-denied">
            {recordChangeReason}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => setReturnToStockBale(null)}
            data-testid="button-cancel-return-to-stock"
          >
            {t("factory-stock.cancel")}
          </Button>
          {renderButton()}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BaleKgSection({ returnToStockBale }: { returnToStockBale: BaleRow | null }) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <DialogDescription>
      {tNode("factory-stock.baleKg", {
        referenceNumber: <span className="font-mono font-semibold">{returnToStockBale?.bale?.referenceNumber}</span>,
        value:
          returnToStockBale?.product?.name || returnToStockBale?.bale?.productName
            ? ` — ${returnToStockBale?.product?.name || returnToStockBale?.bale?.productName}`
            : "",
        weightKg: returnToStockBale?.bale?.weightKg,
      })}
    </DialogDescription>
  );
}
