import { FileDropField } from "@/components/ui/file-drop-field";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Upload, Download, CheckCircle2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { API } from "@/lib/api/endpoints";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importStockItemsCatalog, importStockItemsText } from "@/i18n/catalog/import-stock-items";

// Update Categories tab

interface CategoryRow {
  itemCode: string;
  categoryName: string;
  status: "ok" | "duplicate" | "empty";
}

type CategoryUpdateResult = {
  updated: number;
  notFound: number;
  categoryNotFound: number;
  notFoundCodes: string[];
  categoryNotFoundNames: string[];
};

/** Reads Item Code / Category Name columns and flags empty or duplicate item codes. */
function parseCategoryRows(jsonData: Record<string, unknown>[]): CategoryRow[] {
  const keys = Object.keys(jsonData[0]);
  const itemCodeKey = keys.find((k) => k.toLowerCase().replace(/[\s_]/g, "") === "itemcode") ?? keys[0];
  const catKey = keys.find((k) => k.toLowerCase().replace(/[\s_]/g, "") === "categoryname") ?? keys[1];

  const seen = new Set<string>();
  return jsonData.map((row) => {
    const itemCode = String(row[itemCodeKey] || "").trim();
    const categoryName = String(row[catKey] || "").trim();
    const key = itemCode.toLowerCase();
    let status: CategoryRow["status"] = "ok";
    if (!itemCode || !categoryName) status = "empty";
    else if (seen.has(key)) status = "duplicate";
    else seen.add(key);
    return { itemCode, categoryName, status };
  });
}

function updateResultDescription(data: CategoryUpdateResult) {
  const parts = [importStockItemsText("import-stock-items.itemsUpdated", { count: data.updated })];
  if (data.notFound) parts.push(importStockItemsText("import-stock-items.codesNotFound", { count: data.notFound }));
  if (data.categoryNotFound)
    parts.push(importStockItemsText("import-stock-items.categoriesNotFound", { count: data.categoryNotFound }));
  return parts.join(", ");
}

/** Rows of the chosen file with the result of checking each one. */
function CategoryUpdatePreviewTable({ rows }: { rows: CategoryRow[] }) {
  const { t, tNode } = useModuleTranslation(importStockItemsCatalog);
  return (
    <div className="border rounded-md overflow-auto max-h-80">
      <MobileCardsTable className="w-full">
        <thead className="sticky top-0 z-30 bg-muted">
          <tr className="border-b">
            <th className="text-start p-2 text-sm font-medium w-8">#</th>
            <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.itemCode")}</th>
            <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.category")}</th>
            <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 200).map((row, i) => (
            <tr key={i} className={`border-b last:border-b-0 ${row.status !== "ok" ? "opacity-50" : ""}`}>
              <td className="p-2 text-sm text-muted-foreground">{i + 2}</td>
              <td className="p-2 text-sm font-mono">
                {row.itemCode || <span className="text-muted-foreground italic">{t("import-stock-items.empty")}</span>}
              </td>
              <td className="p-2 text-sm">
                {row.categoryName || (
                  <span className="text-muted-foreground italic">{t("import-stock-items.empty")}</span>
                )}
              </td>
              <td className="p-2">
                {row.status === "ok" && (
                  <Badge variant="success" className="border-0">
                    {t("import-stock-items.valid2")}
                  </Badge>
                )}
                {row.status === "duplicate" && <Badge variant="outline">{t("import-stock-items.duplicate2")}</Badge>}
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
  );
}

export function UpdateCategoriesTab() {
  const { t, tNode } = useModuleTranslation(importStockItemsCatalog);
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<CategoryRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<CategoryUpdateResult | null>(null);
  const downloadTemplate = async () => {
    const { ExcelJS } = await import("@/lib/excelHelper");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Categories");
    ws.columns = [
      { header: "Item Code", key: "itemCode", width: 20 },
      { header: "Category Name", key: "categoryName", width: 30 },
    ];
    ws.getRow(1).font = { bold: true };
    ws.addRow({ itemCode: "ITEM001", categoryName: "AJ" });
    ws.addRow({ itemCode: "ITEM002", categoryName: "AJ" });
    ws.addRow({ itemCode: "ITEM003", categoryName: "BL" });
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    downloadBlob(blob, "update_categories_template.xlsx");
    toast({ title: t("import-stock-items.templateDownloaded"), description: t("import-stock-items.fillInItemCode") });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const { read, utils } = await import("@/lib/excelHelper");
    const f = e.target.files?.[0];
    if (!f) return;
    setResult(null);
    setFileName(f.name);
    try {
      const data = await f.arrayBuffer();
      const workbook = await read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = utils.sheet_to_json(worksheet);
      if (jsonData.length === 0) {
        toast({ title: t("import-stock-items.emptyFile"), variant: "destructive" });
        return;
      }
      const parsed = parseCategoryRows(jsonData);
      setRows(parsed);
      const valid = parsed.filter((r) => r.status === "ok").length;
      toast({
        title: t("import-stock-items.fileLoaded"),
        description: t("import-stock-items.validRowsReadyTo", { valid: String(valid) }),
      });
    } catch {
      toast({
        title: t("import-stock-items.errorReadingFile"),
        description: t("import-stock-items.pleaseUploadAValid"),
        variant: "destructive",
      });
    }
  };

  const handleImport = async () => {
    const valid = rows.filter((r) => r.status === "ok");
    if (valid.length === 0) {
      toast({ title: t("import-stock-items.nothingToImport"), variant: "destructive" });
      return;
    }
    setIsProcessing(true);
    try {
      const res = await apiRequest("POST", "/api/stock-items/update-categories", {
        rows: valid.map((r) => ({ itemCode: r.itemCode, categoryName: r.categoryName })),
      });
      const data = await res.json();
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      toast({
        title: t("import-stock-items.updateComplete"),
        description: updateResultDescription(data),
        variant: data.notFound > 0 || data.categoryNotFound > 0 ? "destructive" : "default",
      });
    } catch (err) {
      toast({
        title: t("import-stock-items.updateFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const validCount = rows.filter((r) => r.status === "ok").length;

  const renderAlertDescription = (activeResult: NonNullable<typeof result>) => (
    <Alert variant={activeResult.notFound > 0 || activeResult.categoryNotFound > 0 ? "destructive" : "default"}>
      <CheckCircle2 className="h-4 w-4" />
      <AlertDescription className="space-y-1">
        <p>
          {tNode("import-stock-items.itemsUpdatedSuccessfully", { updated: <strong>{activeResult.updated}</strong> })}
        </p>
        {activeResult.notFound > 0 && (
          <div>
            <p className="text-muted-foreground">
              {tNode("import-stock-items.itemCodeSNot", {
                notFound: activeResult.notFound,
                notFoundCodes: (
                  <span className="font-mono text-xs">
                    {activeResult.notFoundCodes.slice(0, 8).join(", ")}
                    {activeResult.notFoundCodes.length > 8
                      ? ` ${t("import-stock-items.more", { value: String(activeResult.notFoundCodes.length - 8) })}`
                      : ""}
                  </span>
                ),
              })}
            </p>
          </div>
        )}
        {activeResult.categoryNotFound > 0 && (
          <div>
            <p className="text-muted-foreground">
              {tNode("import-stock-items.categoryNameSNot", {
                categoryNotFound: activeResult.categoryNotFound,
                categoryNotFoundNames: (
                  <span className="font-mono text-xs">
                    {activeResult.categoryNotFoundNames.slice(0, 8).join(", ")}
                    {activeResult.categoryNotFoundNames.length > 8
                      ? ` ${t("import-stock-items.more", { value: String(activeResult.categoryNotFoundNames.length - 8) })}`
                      : ""}
                  </span>
                ),
              })}
            </p>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("import-stock-items.updateItemCategories")}</CardTitle>
          <CardDescription>{t("import-stock-items.uploadAnExcelFile")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border bg-muted/40 p-4 text-sm space-y-1">
            <p className="font-medium">{t("import-stock-items.requiredColumns")}</p>
            <p className="text-muted-foreground">
              <span className="font-mono bg-background px-1 rounded-sm">{t("import-stock-items.itemCode")}</span>{" "}
              {t("import-stock-items.mustMatchAnExisting")}
            </p>
            <p className="text-muted-foreground">
              <span className="font-mono bg-background px-1 rounded-sm">{t("import-stock-items.categoryName")}</span>{" "}
              {t("import-stock-items.mustMatchAnExisting2")}
            </p>
            <p className="text-muted-foreground">{t("import-stock-items.eachRowUpdatesOne")}</p>
          </div>

          <Button
            variant="outline"
            onClick={voidAsync(downloadTemplate)}
            data-testid="button-download-categories-template"
          >
            <Download className="h-4 w-4 me-2" /> {t("import-stock-items.downloadTemplate")}
          </Button>

          <div className="space-y-2">
            <Label htmlFor="cat-file-upload">{t("import-stock-items.selectExcelFile")}</Label>
            <FileDropField
              id="cat-file-upload"
              ref={fileInputRef}
              selected={fileName && tNode("import-stock-items.selected", { name: fileName })}
              accept=".xlsx,.xls"
              onChange={voidAsync(handleFileChange)}
              disabled={isProcessing}
              data-testid="input-categories-file-upload"
            />
          </div>
          {result && renderAlertDescription(result)}
        </CardContent>
      </Card>

      {rows.length > 0 && (
        <Card>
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
          </CardHeader>
          <CardContent>
            <CategoryUpdatePreviewTable rows={rows} />

            <div className="flex gap-4 mt-4">
              <Button
                onClick={voidAsync(handleImport)}
                disabled={isProcessing || validCount === 0 || !!result}
                data-testid="button-update-categories"
              >
                <Upload className="h-4 w-4 me-2" />
                {isProcessing
                  ? t("import-stock-items.updating")
                  : t("import-stock-items.updateItems", { count: Number(validCount), validCount: String(validCount) })}
              </Button>
              {result && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setRows([]);
                    setResult(null);
                    setFileName("");
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                >
                  {t("import-stock-items.uploadAnotherFile")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
