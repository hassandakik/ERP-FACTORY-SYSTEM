import { formatNumber } from "@/lib/format";
import type { FinalizePreview } from "@/pages/factory/factorypendinginvoiceverify/types";
import { DataTable } from "@/components/ui/data-table";

import { CheckCircle } from "lucide-react";

import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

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
  const form = useLinkedDialogForm({ invoiceDate });
  return (
    <FormDialog
      open={showFinalizePreview}
      onOpenChange={setShowFinalizePreview}
      form={form}
      title={t("factory-sales.finalizeInvoicePreview")}
      onSubmit={() => {
        setShowFinalizePreview(false);
        finalizeMutation.mutate(invoiceDate);
      }}
      pending={finalizeMutation.isPending}
      submitKey="none"
      submit={{
        hidden: !finalizePreview,
        label: (
          <>
            <CheckCircle className="me-2 h-4 w-4" />
            {t("factory-sales.confirmFinalize")}
          </>
        ),
        pendingLabel: t("factory-sales.confirmFinalize"),
        testId: "button-confirm-finalize",
      }}
      cancel={{ hidden: !finalizePreview, label: t("factory-sales.cancel"), testId: "button-cancel-finalize" }}
      otherErrors="caller"
      contentClassName="max-w-2xl max-h-[80vh] overflow-y-auto"
    >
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

          <FormTextField
            control={form.control}
            name="invoiceDate"
            label={t("factory-sales.invoiceDate")}
            onValueChange={setInvoiceDate}
            inputProps={{ type: "date" }}
            testId="input-invoice-date"
          />
        </div>
      )}
    </FormDialog>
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
