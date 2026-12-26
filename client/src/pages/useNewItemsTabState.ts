// Extracted from ./ImportStockItems.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { importStockItemsText as text } from "@/i18n/catalog/import-stock-items";
import { doneToast, errorToast } from "@/lib/errorToast";

// ─── New Items tab types ──────────────────────────────────────────────────────

interface ImportRow {
  code: string;
  name: string;
  unit?: string;
  stockGroupCode?: string;
}

interface ValidationError {
  row: number;
  field: string;
  message: string;
}

// ─── Barcodes tab types ───────────────────────────────────────────────────────

export interface BarcodeRow {
  itemCode: string;
  barcode: string;
  status: "ok" | "duplicate" | "empty";
}

export function useNewItemsTabState() {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [file, setFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<ImportRow[]>([]);
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [importComplete, setImportComplete] = useState(false);

  const downloadTemplate = async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const template = [
      {
        code: "ITEM001",
        name: "Cotton Bale Grade A",
        unit: "Bale",
        stockGroupCode: "GRP001",
      },
      {
        code: "ITEM002",
        name: "Cotton Bale Grade B",
        unit: "Bale",
        stockGroupCode: "GRP001",
      },
    ];
    const ws = utils.json_to_sheet(template);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Stock Items");
    await writeFile(wb, "stock_items_template.xlsx");
    toast(doneToast(text("import-stock-items.templateDownloaded"), text("import-stock-items.useThisTemplateTo")));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    e.currentTarget.value = "";
    // Load ExcelJS only after the input is reset: React clears currentTarget once the handler awaits.
    const { read, utils } = await import("@/lib/excelHelper");
    setFile(selectedFile);
    setErrors([]);
    setPreviewData([]);
    setImportComplete(false);
    try {
      const data = await selectedFile.arrayBuffer();
      const workbook = await read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = utils.sheet_to_json(worksheet);
      if (jsonData.length === 0) {
        toast(errorToast(text("import-stock-items.emptyFile"), text("import-stock-items.theExcelFileIs")));
        return;
      }
      const headerRow = utils.sheet_to_json<string[]>(worksheet, { header: 1 })[0] || [];
      const columns = headerRow.map((h) => String(h || "").trim());
      const missingCols = ["code", "name"].filter((c) => !columns.includes(c));
      if (missingCols.length > 0) {
        toast(
          errorToast(
            text("import-stock-items.missingRequiredColumns"),
            text("import-stock-items.expectedCodeNameFound", {
              columns: columns.slice(0, 5).join(", "),
            })
          )
        );
        return;
      }
      const { rows, validationErrors } = readItemRows(jsonData);
      setPreviewData(rows);
      setErrors(validationErrors);
      toast(validationToast(rows.length, validationErrors.length));
    } catch {
      toast(errorToast(text("import-stock-items.errorReadingFile"), text("import-stock-items.pleaseEnsureTheFile")));
    }
  };

  const handleImport = async () => {
    if (!selectedCompany) {
      toast({ title: text("import-stock-items.noCompanySelected"), variant: "destructive" });
      return;
    }
    if (errors.length > 0) {
      toast(errorToast(text("import-stock-items.cannotImport"), text("import-stock-items.fixValidationErrorsFirst")));
      return;
    }
    setIsProcessing(true);
    try {
      const stockGroupsData: { id: number; code: string }[] = await apiRequest("GET", API.stockGroups.list.path).then(
        (r) => r.json()
      );
      const stockGroupMap = new Map(stockGroupsData.map((sg) => [sg.code, sg.id]));
      const itemsToImport = previewData.map((row) => {
        const item: {
          companyId: number;
          code: string;
          name: string;
          uom: string;
          active: boolean;
          stockGroupId?: number;
        } = {
          companyId: selectedCompany.id,
          code: row.code,
          name: row.name,
          uom: row.unit || "Bale",
          active: true,
        };
        if (row.stockGroupCode && stockGroupMap.has(row.stockGroupCode))
          item.stockGroupId = stockGroupMap.get(row.stockGroupCode);
        return item;
      });
      await apiRequest("POST", "/api/stock-items/import", { items: itemsToImport });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      setImportComplete(true);
      toast(
        doneToast(
          text("import-stock-items.importSuccessful"),
          text("import-stock-items.successfullyImportedStockItems", { count: String(itemsToImport.length) })
        )
      );
    } catch (error) {
      toast(
        errorToast(
          text("import-stock-items.importFailed"),
          getErrorDetails(error).message || text("import-stock-items.failedToImportStock")
        )
      );
    } finally {
      setIsProcessing(false);
    }
  };
  return {
    downloadTemplate,
    errors,
    file,
    handleFileChange,
    handleImport,
    importComplete,
    isProcessing,
    previewData,
    setErrors,
    setFile,
    setImportComplete,
    setPreviewData,
  };
}

/** Import rows with every missing code or name; row numbers match the spreadsheet. */
function readItemRows(sheetRows: Record<string, unknown>[]) {
  const validationErrors: ValidationError[] = [];
  const cell = (value: unknown) => String(value || "").trim();
  const rows = sheetRows.map((row, index): ImportRow => {
    const code = cell(row.code);
    const name = cell(row.name);
    if (!code)
      validationErrors.push({ row: index + 2, field: "code", message: text("import-stock-items.codeIsRequired") });
    if (!name)
      validationErrors.push({ row: index + 2, field: "name", message: text("import-stock-items.nameIsRequired") });
    return {
      code,
      name,
      unit: row.unit ? String(row.unit).trim() : "Bale",
      stockGroupCode: row.stockGroupCode ? String(row.stockGroupCode).trim() : undefined,
    };
  });
  return { rows, validationErrors };
}

function validationToast(rowCount: number, errorCount: number) {
  return errorCount === 0
    ? doneToast(
        text("import-stock-items.fileValidated"),
        text("import-stock-items.stockItemsReadyTo", { count: String(rowCount) })
      )
    : errorToast(
        text("import-stock-items.validationErrorsFound"),
        text("import-stock-items.errorsFoundPleaseFix", { count: String(errorCount) })
      );
}
