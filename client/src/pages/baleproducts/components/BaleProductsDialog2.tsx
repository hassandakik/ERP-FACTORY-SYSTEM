import type { ImportPreviewRow } from "@/pages/baleproducts/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { useBaleProductsModel } from "../useBaleProductsModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog, BaleproductsMessage } from "@/i18n/catalog/baleproducts";

type Model = ReturnType<typeof useBaleProductsModel>;

const BALE_PRODUCTS_DIALOG2_COLUMNS: DataTableColumn<ImportPreviewRow>[] = [
  {
    id: "articleCode",
    header: <BaleproductsMessage k="baleproducts.articleCode" />,
    className: "font-mono font-medium",
    cell: (row) => row.articleCode,
  },
  {
    id: "name",
    header: <BaleproductsMessage k="baleproducts.name" />,
    cell: (row) => (row.sourceOnly ? <BaleproductsMessage k="baleproducts.existingProduct" /> : row.name),
  },
  {
    id: "category",
    header: <BaleproductsMessage k="baleproducts.category" />,
    className: "text-muted-foreground",
    cell: (row) =>
      row.sourceOnly ? (
        <BaleproductsMessage k="baleproducts.unchanged" />
      ) : (
        row.category || <BaleproductsMessage k="baleproducts.uncategorized" />
      ),
  },
  {
    id: "source",
    header: <BaleproductsMessage k="baleproducts.source" />,
    className: "text-muted-foreground",
    cell: (row) => row.source || <BaleproductsMessage k="baleproducts.unchanged" />,
  },
  { id: "weightBale", header: "Weight/Bale", cell: (row) => row.weightPerBaleKg || "-" },
  {
    id: "sellPrice",
    header: <BaleproductsMessage k="baleproducts.sellPrice" />,
    cell: (row) => (row.sellingPrice != null ? Number(row.sellingPrice).toLocaleString() : "-"),
  },
  {
    id: "description",
    header: <BaleproductsMessage k="baleproducts.description" />,
    className: "text-muted-foreground",
    cell: (row) => row.description || "-",
  },
];

export function BaleProductsDialog2({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(baleproductsCatalog);
  const {
    importDialogOpen,
    setImportDialogOpen,
    importPreview,
    setImportPreview,
    importError,
    setImportFile,
    importMutation,
    handleConfirmImport,
  } = model;
  return (
    <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("baleproducts.importPreview")}</DialogTitle>
          <DialogDescription>
            {tNode("baleproducts.reviewProductSImport", { count: importPreview.length })}
          </DialogDescription>
        </DialogHeader>

        {importError && <div className="text-destructive text-sm p-2 rounded-md bg-destructive/10">{importError}</div>}

        <DataTable columns={BALE_PRODUCTS_DIALOG2_COLUMNS} rows={importPreview} rowKey={(_row, idx) => idx} />

        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setImportDialogOpen(false);
              setImportFile(null);
              setImportPreview([]);
            }}
            data-testid="button-cancel-import"
          >
            {t("baleproducts.cancel")}
          </Button>
          <Button
            onClick={handleConfirmImport}
            disabled={importMutation.isPending || importPreview.length === 0}
            data-testid="button-confirm-import"
          >
            {importMutation.isPending
              ? t("baleproducts.importing")
              : t("baleproducts.importProducts", { count: String(importPreview.length) })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
