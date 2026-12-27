/**
 * Excel import preview dialog for the container loading scanner.
 *
 * Split out of FactoryContainerLoadingScan.tsx unchanged: the mode is decided
 * by the uploaded sheet (ref-number vs article-code) and the confirm button
 * keeps its per-mode label and disabled rule.
 */
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

function RefNumberPreview({ refNumbers }: { refNumbers: string[] }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <>
      <p className="text-sm text-muted-foreground">{t("factory-loading.eachBaleWillBe")}</p>
      <div className="border rounded-md overflow-auto max-h-[320px] max-sm:max-h-none max-sm:overflow-visible">
        <DataTable
          columns={[
            {
              id: "number",
              header: "#",
              className: "text-muted-foreground text-sm",
              phone: "hidden",
              cell: (_ref, i) => i + 1,
            },
            { id: "refCode", header: t("factory-loading.refCode"), className: "font-mono text-sm", cell: (ref) => ref },
          ]}
          rows={refNumbers}
          rowKey={(_ref, i) => i}
          rowProps={(_ref, i) => ({ "data-testid": `row-import-ref-${i}` })}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {tNode("factory-loading.balesByRefBale", { count: refNumbers.length })}
      </p>
    </>
  );
}

function ArticleCodePreview({ rows }: { rows: Array<{ articleCode: string; qty: number }> }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <>
      <p className="text-sm text-muted-foreground">{t("factory-loading.balesWillBeAdded")}</p>
      {rows.length > 0 && (
        <div className="border rounded-md overflow-auto max-h-[320px] max-sm:max-h-none max-sm:overflow-visible">
          <DataTable
            columns={[
              {
                id: "articleCode",
                header: t("factory-loading.articleCode"),
                className: "font-mono text-sm",
                cell: (row) => row.articleCode,
              },
              {
                id: "qty",
                header: t("factory-loading.qty"),
                numeric: true,
                className: "font-mono text-sm",
                cell: (row) => row.qty,
              },
            ]}
            rows={rows}
            rowKey={(_row, i) => i}
            rowProps={(_row, i) => ({ "data-testid": `row-import-preview-${i}` })}
          />
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {rows.reduce((s, r) => s + r.qty, 0)} {tNode("factory-loading.totalBalesAcrossArticle", { count: rows.length })}
      </p>
    </>
  );
}

export function ImportBalesDialog({ model }: { model: FactoryContainerLoadingScanModel }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { importMode, importPreview, importRefNumbers, bulkImportMutation } = model;
  const isRefMode = importMode === "refNumber";
  const nothingToImport = isRefMode ? importRefNumbers.length === 0 : importPreview.length === 0;
  return (
    <Dialog
      open={model.showImportDialog}
      onOpenChange={(open) => {
        model.setShowImportDialog(open);
        if (!open) model.closeImportDialog();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("factory-loading.importBalesFromExcel")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">{t("factory-loading.downloadTemplate")}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={voidAsync(() => model.downloadTemplate("ref"))}
              data-testid="button-download-ref-template"
            >
              <Download className="h-3 w-3 me-1" />
              {t("factory-loading.refNumber")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={voidAsync(() => model.downloadTemplate("articleCode"))}
              data-testid="button-download-article-template"
            >
              <Download className="h-3 w-3 me-1" />
              {t("factory-loading.articleCode")}
            </Button>
          </div>
          {isRefMode ? <RefNumberPreview refNumbers={importRefNumbers} /> : <ArticleCodePreview rows={importPreview} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={model.closeImportDialog} data-testid="button-cancel-import">
            {t("factory-loading.cancel")}
          </Button>
          <Button
            onClick={model.submitImport}
            disabled={bulkImportMutation.isPending || nothingToImport}
            data-testid="button-confirm-import"
          >
            {bulkImportMutation.isPending
              ? t("factory-loading.importing")
              : isRefMode
                ? t("factory-loading.addBales", { count: importRefNumbers.length })
                : t("factory-loading.addBales", { count: importPreview.reduce((s, r) => s + r.qty, 0) })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
