import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { useBaleProductsModel } from "../useBaleProductsModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";

type Model = ReturnType<typeof useBaleProductsModel>;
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

        <Table mobileLayout="cards">
          <ArticleCodeTableHeader />
          <TableBody>
            {importPreview.map((row, idx) => (
              <TableRow key={idx}>
                <TableCell className="font-mono font-medium">{row.articleCode}</TableCell>
                <TableCell>{row.sourceOnly ? t("baleproducts.existingProduct") : row.name}</TableCell>
                <TableCell className="text-muted-foreground">
                  {row.sourceOnly ? t("baleproducts.unchanged") : row.category || t("baleproducts.uncategorized")}
                </TableCell>
                <TableCell className="text-muted-foreground">{row.source || t("baleproducts.unchanged")}</TableCell>
                <TableCell>{row.weightPerBaleKg || "-"}</TableCell>
                <TableCell>{row.sellingPrice != null ? Number(row.sellingPrice).toLocaleString() : "-"}</TableCell>
                <TableCell className="text-muted-foreground">{row.description || "-"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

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

function ArticleCodeTableHeader() {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{t("baleproducts.articleCode")}</TableHead>
        <TableHead>{t("baleproducts.name")}</TableHead>
        <TableHead>{t("baleproducts.category")}</TableHead>
        <TableHead>{t("baleproducts.source")}</TableHead>
        <TableHead>Weight/Bale</TableHead>
        <TableHead>{t("baleproducts.sellPrice")}</TableHead>
        <TableHead>{t("baleproducts.description")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
