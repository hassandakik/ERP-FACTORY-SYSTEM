import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Upload, Download, CheckCircle2, Barcode, Package, Tag } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { UpdateCategoriesTab } from "./import-stock-items/UpdateCategoriesTab";
import { NewItemsTab } from "./ImportStockItemsNewItemsTab";
import { useBarcodesTabState } from "./ImportStockItemsUseBarcodesTabState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importStockItemsCatalog } from "@/i18n/catalog/import-stock-items";
import { type BarcodeRow } from "@/pages/useNewItemsTabState";

const STOCK_IMPORT_TABS = ["items", "barcodes", "categories"] as const;
type StockImportTab = (typeof STOCK_IMPORT_TABS)[number];

// ═════════════════════════════════════════════════════════════════════════════
// Barcodes tab
// ═════════════════════════════════════════════════════════════════════════════

function BarcodeColumnsHelp() {
  const { t } = useModuleTranslation(importStockItemsCatalog);
  return (
    <div className="rounded-md border bg-muted/40 p-4 text-sm space-y-1">
      <p className="font-medium">{t("import-stock-items.requiredColumns")}</p>
      <p className="text-muted-foreground">
        <span className="font-mono bg-background px-1 rounded-sm">{t("import-stock-items.itemCode")}</span>{" "}
        {t("import-stock-items.mustMatchThePrimary")}
      </p>
      <p className="text-muted-foreground">
        <span className="font-mono bg-background px-1 rounded-sm">{t("import-stock-items.barcode")}</span>{" "}
        {t("import-stock-items.theBarcodeAliasTo")}
      </p>
      <p className="text-muted-foreground">{t("import-stock-items.oneItemCanHave")}</p>
    </div>
  );
}

type BarcodeImportResult = NonNullable<ReturnType<typeof useBarcodesTabState>["result"]>;

function BarcodeImportResultAlert({ result }: { result: BarcodeImportResult }) {
  const { t, tNode } = useModuleTranslation(importStockItemsCatalog);
  return (
    <Alert variant={result.notFound > 0 ? "destructive" : "default"}>
      <CheckCircle2 className="h-4 w-4" />
      <AlertDescription className="space-y-1">
        <p>
          {tNode("import-stock-items.barcodesImportedSuccessfully", { imported: <strong>{result.imported}</strong> })}
        </p>
        {result.skipped > 0 && (
          <p className="text-muted-foreground">
            {tNode("import-stock-items.skippedAlreadyAssigned", { skipped: result.skipped })}
          </p>
        )}
        {result.notFound > 0 && (
          <div>
            <p>{tNode("import-stock-items.itemCodesNotFoundHeading", { notFound: result.notFound })}</p>
            <p className="font-mono text-xs mt-1">
              {result.notFoundCodes.slice(0, 10).join(", ")}
              {result.notFoundCodes.length > 10
                ? ` ${t("import-stock-items.more", { value: String(result.notFoundCodes.length - 10) })}`
                : ""}
            </p>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}

function BarcodesTab() {
  const { t, tNode } = useModuleTranslation(importStockItemsCatalog);
  const {
    downloadTemplate,
    file,
    fileInputRef,
    handleFileChange,
    handleImport,
    isProcessing,
    result,
    rows,
    setFile,
    setResult,
    setRows,
    validCount,
  } = useBarcodesTabState();

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("import-stock-items.uploadBarcodeFile")}</CardTitle>
          <CardDescription>{t("import-stock-items.matchBarcodesToExisting")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <BarcodeColumnsHelp />

          <Button
            variant="outline"
            onClick={voidAsync(downloadTemplate)}
            data-testid="button-download-barcode-template"
          >
            <Download className="h-4 w-4 me-2" />
            {t("import-stock-items.downloadTemplate")}
          </Button>

          <div className="space-y-2">
            <Label htmlFor="barcode-file-upload">{t("import-stock-items.selectExcelFile")}</Label>
            <Input
              id="barcode-file-upload"
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={voidAsync(handleFileChange)}
              disabled={isProcessing}
              data-testid="input-barcode-file-upload"
            />
            {file && (
              <p className="text-sm text-muted-foreground">
                {tNode("import-stock-items.selected", { name: file.name })}
              </p>
            )}
          </div>

          {result && <BarcodeImportResultAlert result={result} />}
        </CardContent>
      </Card>

      {rows.length > 0 && (
        <Card>
          <ImportPreviewHeader validCount={validCount} rows={rows} />
          <CardContent>
            <div className="border rounded-md overflow-auto max-h-96">
              <MobileCardsTable className="w-full">
                <thead className="sticky top-0 z-30 bg-muted">
                  <tr className="border-b">
                    <th className="text-start p-2 text-sm font-medium w-8">#</th>
                    <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.itemCode")}</th>
                    <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.barcode")}</th>
                    <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 200).map((row, i) => (
                    <tr
                      key={i}
                      className={`border-b last:border-b-0 ${row.status !== "ok" ? "opacity-50" : ""}`}
                      data-testid={`row-barcode-preview-${i}`}
                    >
                      <td className="p-2 text-sm text-muted-foreground">{i + 2}</td>
                      <td className="p-2 text-sm font-mono">
                        {row.itemCode || (
                          <span className="text-muted-foreground italic">{t("import-stock-items.empty")}</span>
                        )}
                      </td>
                      <td className="p-2 text-sm font-mono">
                        {row.barcode || (
                          <span className="text-muted-foreground italic">{t("import-stock-items.empty")}</span>
                        )}
                      </td>
                      <td className="p-2">
                        {row.status === "ok" && (
                          <Badge variant="success" className="border-0">
                            {t("import-stock-items.valid2")}
                          </Badge>
                        )}
                        {row.status === "duplicate" && (
                          <Badge variant="outline">{t("import-stock-items.duplicate2")}</Badge>
                        )}
                        {row.status === "empty" && <Badge variant="outline">{t("import-stock-items.empty2")}</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
              {rows.length > 200 && (
                <div className="p-2 text-center text-sm text-muted-foreground border-t">
                  {tNode("import-stock-items.showingFirst200Of", { count: rows.length })}
                </div>
              )}
            </div>

            <div className="flex gap-4 mt-4">
              <Button
                onClick={voidAsync(handleImport)}
                disabled={isProcessing || validCount === 0 || !!result}
                data-testid="button-import-barcodes"
              >
                <Upload className="h-4 w-4 me-2" />
                {isProcessing
                  ? t("import-stock-items.importing")
                  : t("import-stock-items.importBarcodes", { count: Number(validCount), validCount })}
              </Button>
              {result && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFile(null);
                    setRows([]);
                    setResult(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  data-testid="button-import-barcodes-reset"
                >
                  {t("import-stock-items.importAnotherFile")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ImportPreviewHeader({ validCount, rows }: { validCount: number; rows: BarcodeRow[] }) {
  const { t, tNode } = useModuleTranslation(importStockItemsCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2 flex-wrap">
        {t("import-stock-items.preview")}
        <Badge variant="secondary">{tNode("import-stock-items.valid", { validCount })}</Badge>
        {rows.filter((r) => r.status === "duplicate").length > 0 && (
          <Badge variant="outline">
            {rows.filter((r) => r.status === "duplicate").length} {t("import-stock-items.duplicate")}
          </Badge>
        )}
        {rows.filter((r) => r.status === "empty").length > 0 && (
          <Badge variant="outline">
            {rows.filter((r) => r.status === "empty").length} {t("import-stock-items.empty")}
          </Badge>
        )}
      </CardTitle>
      <CardDescription>{t("import-stock-items.onlyValidRowsWill")}</CardDescription>
    </CardHeader>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Page shell
// ═════════════════════════════════════════════════════════════════════════════

export default function ImportStockItems() {
  const { t } = useModuleTranslation(importStockItemsCatalog);
  const [tab, setTab] = useHubQueryState<StockImportTab>({
    key: "tab",
    allowedValues: STOCK_IMPORT_TABS,
    defaultValue: "items",
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("import-stock-items.importStockItems")}
        subtitle={t("import-stock-items.bulkImportItemsOr")}
        backTarget="/create"
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as StockImportTab)}>
        <TabsList aria-label={t("import-stock-items.stockImportSections")}>
          <TabsTrigger value="items" data-testid="tab-new-items">
            <Package className="h-4 w-4 me-2" />
            {t("import-stock-items.newItems")}
          </TabsTrigger>
          <TabsTrigger value="barcodes" data-testid="tab-barcodes">
            <Barcode className="h-4 w-4 me-2" />
            {t("import-stock-items.barcodes")}
          </TabsTrigger>
          <TabsTrigger value="categories" data-testid="tab-categories">
            <Tag className="h-4 w-4 me-2" />
            {t("import-stock-items.updateCategories")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="mt-4">
          <NewItemsTab />
        </TabsContent>

        <TabsContent value="barcodes" className="mt-4">
          <BarcodesTab />
        </TabsContent>

        <TabsContent value="categories" className="mt-4">
          <UpdateCategoriesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
