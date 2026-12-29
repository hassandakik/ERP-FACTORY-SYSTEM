import { formatNumber } from "@/lib/format";
import type { FinalizePreview } from "@/pages/factory/factorypendinginvoiceverify/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle } from "lucide-react";

import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

export function FactoryPendingInvoiceVerifyDialog4({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    showFinalizePreview,
    setShowFinalizePreview,
    finalizePreview,
    invoiceDate,
    setInvoiceDate,
    finalizeMutation,
  } = model;
  return (
    <Dialog open={showFinalizePreview} onOpenChange={setShowFinalizePreview}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("factory-sales.finalizeInvoicePreview")}</DialogTitle>
        </DialogHeader>
        {finalizePreview && (
          <div className="space-y-4">
            <BalesInOrderSection finalizePreview={finalizePreview} />

            {finalizePreview.baleCount > 0 && (
              <>
                <DataTable
                  columns={[
                    {
                      id: "reference",
                      header: t("factory-sales.reference"),
                      className: "font-mono text-sm",
                      cell: (b) => b.baleReference,
                    },
                    {
                      id: "product",
                      header: t("factory-sales.product"),
                      className: "text-sm",
                      cell: (b) => b.productName,
                    },
                    {
                      id: "weightKg",
                      header: t("factory-sales.weightKg"),
                      numeric: true,
                      className: "font-mono text-sm",
                      cell: (b) => formatNumber(b.weightKg),
                    },
                    {
                      id: "location",
                      header: t("factory-sales.location"),
                      className: "text-sm",
                      cell: (b) => b.locationName,
                    },
                  ]}
                  rows={finalizePreview.bales.slice(0, 50)}
                  rowKey={(b) => b.id}
                  rowProps={(b) => ({ "data-testid": `row-preview-bale-${b.id}` })}
                />
                {finalizePreview.bales.length > 50 && (
                  <p className="px-3 py-2 text-center text-xs text-muted-foreground">
                    {tNode("factory-sales.andMoreBales", { value: finalizePreview.bales.length - 50 })}
                  </p>
                )}
              </>
            )}

            <NoStockRemovalMessage preview={finalizePreview} />

            <div className="space-y-3 pt-1">
              <div className="space-y-1">
                <label className="text-sm font-medium">{t("factory-sales.invoiceDate")}</label>
                <Input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  data-testid="input-invoice-date"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setShowFinalizePreview(false)}
                  data-testid="button-cancel-finalize"
                >
                  {t("factory-sales.cancel")}
                </Button>
                <Button
                  onClick={() => {
                    setShowFinalizePreview(false);
                    finalizeMutation.mutate(invoiceDate);
                  }}
                  disabled={finalizeMutation.isPending}
                  data-testid="button-confirm-finalize"
                >
                  <CheckCircle className="me-2 h-4 w-4" />
                  {t("factory-sales.confirmFinalize")}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function BalesInOrderSection({ finalizePreview }: { finalizePreview: FinalizePreview }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="text-sm">
        <span className="text-muted-foreground">{t("factory-sales.balesInOrder")}</span>{" "}
        <span className="font-semibold" data-testid="text-preview-total">
          {finalizePreview.totalBalesInOrder}
        </span>
      </div>
      <div className="text-sm">
        <span className="text-muted-foreground">{t("factory-sales.willBeRemovedFrom")}</span>{" "}
        <span className="font-semibold" data-testid="text-preview-removable">
          {finalizePreview.baleCount}
        </span>
      </div>
    </div>
  );
}

function NoStockRemovalMessage({ preview }: { preview: FinalizePreview }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  if (preview.baleCount !== 0) return null;
  const verified = preview.verifiedLoadingBales === preview.totalBalesInOrder && preview.totalBalesInOrder > 0;
  return (
    <p className="text-sm text-muted-foreground" data-testid="text-preview-none">
      {verified ? t("factory-sales.verifiedBalesAlreadySold") : t("factory-sales.noBalesAreCurrently")}
    </p>
  );
}
