import type { DataTableColumn } from "@/components/ui/data-table";
import { HiddenFileInput } from "@/components/ui/hidden-file-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import { Upload } from "lucide-react";
import type { ContainerPriceImportPreviewRow, useContainerDetailModel } from "../useContainerDetailModel";
import { EmptyState } from "@/components/ui/page-state";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog, ContainersMessage } from "@/i18n/catalog/containers";

type Model = ReturnType<typeof useContainerDetailModel>;

const CODE_BARCODE_TO_ITEM_NAME_COLUMNS: DataTableColumn<ContainerPriceImportPreviewRow>[] = [
  {
    id: "codeBarcode",
    header: <ContainersMessage k="containers.codeBarcode" />,
    className: "font-mono text-xs",
    cell: (row) => row.barcode,
  },
  {
    id: "itemName",
    header: <ContainersMessage k="containers.itemName" />,
    className: "text-sm",
    cell: (row) => row.itemName || "—",
  },
];

const STATUS_COLUMN: DataTableColumn<ContainerPriceImportPreviewRow> = {
  id: "status",
  header: <ContainersMessage k="containers.status" />,
  cell: (row, i) => (
    <>
      {row.status === "will_update" && (
        <Badge variant="default" data-testid={`status-preview-${i}`}>
          <ContainersMessage k="containers.update" />
        </Badge>
      )}
      {row.status === "no_change" && (
        <Badge variant="secondary" data-testid={`status-preview-${i}`}>
          <ContainersMessage k="containers.noChange" />
        </Badge>
      )}
      {row.status === "not_found" && (
        <Badge variant="destructive" data-testid={`status-preview-${i}`}>
          <ContainersMessage k="containers.notFound" />
        </Badge>
      )}
      {row.status === "not_in_container" && (
        <Badge variant="secondary" data-testid={`status-preview-${i}`}>
          <ContainersMessage k="containers.notContainer" />
        </Badge>
      )}
      {row.status === "invalid_price" && (
        <Badge variant="destructive" data-testid={`status-preview-${i}`}>
          <ContainersMessage k="containers.invalidPrice" />
        </Badge>
      )}
      {row.status === "invalid" && (
        <Badge variant="destructive" data-testid={`status-preview-${i}`}>
          <ContainersMessage k="containers.invalidRow" />
        </Badge>
      )}
    </>
  ),
};

export function ContainerDetailPriceImportDialog({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  const {
    showPriceImportDialog,
    setShowPriceImportDialog,
    priceImportPreview,
    setPriceImportPreview,
    priceImportParsing,
    priceImportError,
    setPriceImportError,
    priceImportFileRef,
    pricePreviewMutation,
    priceApplyMutation,
    handlePriceImportFile,
    formatAmount,
  } = model;
  return (
    <Dialog
      open={showPriceImportDialog}
      onOpenChange={(open) => {
        if (!open) {
          setPriceImportPreview(null);
          setPriceImportError(null);
        }
        setShowPriceImportDialog(open);
      }}
    >
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{t("containers.importPricingExcel")}</DialogTitle>
          <UploadExcelFileDialog />
        </DialogHeader>

        <div className="flex flex-col gap-4 flex-1 overflow-hidden">
          {/* File upload area */}
          <div
            className="border-2 border-dashed rounded-md p-6 flex flex-col items-center gap-3 cursor-pointer hover-elevate"
            {...activationProps(() => priceImportFileRef.current?.click(), { role: null })}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file) void handlePriceImportFile(file);
            }}
            data-testid="dropzone-price-import"
          >
            <Upload className="w-8 h-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground text-center">
              {t("containers.clickDragExcelFile")}
              <br />
              <span className="text-xs">
                {tNode("containers.priceImportColumns", { barcode: <code>barcode</code>, price: <code>price</code> })}
              </span>
            </p>
            <HiddenFileInput
              ref={priceImportFileRef}
              accept=".xlsx,.xls"
              aria-label={t("containers.importPricingExcel")}
              data-testid="input-price-import-file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handlePriceImportFile(file);
                e.target.value = "";
              }}
            />
          </div>

          {(priceImportParsing || pricePreviewMutation.isPending) && (
            <p className="text-sm text-muted-foreground text-center">{t("containers.readingFileFetching")}</p>
          )}

          {priceImportError && <p className="text-sm text-destructive">{priceImportError}</p>}

          {/* Preview table */}
          {priceImportPreview && priceImportPreview.length > 0 && (
            <div className="overflow-auto flex-1 border rounded-md">
              <DataTable
                columns={[
                  ...CODE_BARCODE_TO_ITEM_NAME_COLUMNS,
                  {
                    id: "currentRate",
                    header: t("containers.currentRate"),
                    className: "text-sm",
                    cell: (row) => (row.currentRate != null ? formatAmount(row.currentRate) : "—"),
                  },
                  {
                    id: "newRate",
                    header: t("containers.newRate"),
                    className: "text-sm font-medium",
                    cell: (row) => (row.newRate != null ? formatAmount(row.newRate) : "—"),
                  },
                  STATUS_COLUMN,
                ]}
                rows={priceImportPreview}
                rowKey={(_row, i) => i}
                rowProps={(_row, i) => ({ "data-testid": `row-price-preview-${i}` })}
              />
            </div>
          )}

          {priceImportPreview && priceImportPreview.length === 0 && (
            <EmptyState title={t("containers.noRowsFoundFile")} />
          )}
        </div>

        {priceImportPreview && priceImportPreview.some((r) => r.status === "will_update") && (
          <div className="flex justify-between items-center pt-2 border-t gap-2 flex-wrap">
            <p className="text-sm text-muted-foreground">
              {priceImportPreview.filter((r) => r.status === "will_update").length} {t("containers.itemSUpdated")}
              {priceImportPreview.some((r) => r.status === "not_found") &&
                ` · ${t("containers.countNotFound", { count: priceImportPreview.filter((r) => r.status === "not_found").length })}`}
              {priceImportPreview.some((r) => r.status === "not_in_container") &&
                ` · ${t("containers.countNotInContainer", { count: priceImportPreview.filter((r) => r.status === "not_in_container").length })}`}
            </p>
            <Button
              onClick={() => {
                const rows = priceImportPreview
                  .filter(
                    (r): r is ContainerPriceImportPreviewRow & { lineItemIds: number[]; newRate: number } =>
                      r.status === "will_update" && !!r.lineItemIds?.length && r.newRate != null
                  )
                  .map((r) => ({ lineItemIds: r.lineItemIds, newRate: r.newRate }));
                priceApplyMutation.mutate(rows);
              }}
              disabled={priceApplyMutation.isPending}
              data-testid="button-save-price-import"
            >
              {priceApplyMutation.isPending ? t("containers.saving") : t("containers.save")}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function UploadExcelFileDialog() {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  return (
    <DialogDescription>
      {tNode("containers.uploadExcelFile", {
        strong: <strong>{t("containers.barcode")}</strong>,
        strong2: <strong>{t("containers.price")}</strong>,
      })}
    </DialogDescription>
  );
}
