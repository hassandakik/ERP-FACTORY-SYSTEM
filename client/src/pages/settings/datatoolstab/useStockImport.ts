import { parseNumericText } from "@/components/ui/numeric-input-value";
import { useState, type ChangeEvent } from "react";
import { useAppMode } from "@/contexts/AppModeContext";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { getApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import type { StockImportRow } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

export interface StockImportController {
  file: File | null;
  preview: StockImportRow[];
  errors: string[];
  isImporting: boolean;
  isComplete: boolean;
  downloadTemplate: () => Promise<void>;
  handleFileChange: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  submit: () => Promise<void>;
  reset: () => void;
}

/** Which columns the file must have. */
const expectedColumnsText = (requiredColumns: string[]) =>
  settingsDataToolsText("settings-data-tools.expectedDownloadTemplateFor", {
    requiredColumns: String(requiredColumns.join(", ")),
  });

/** How many items were imported. */
const stockImportedMessage = (response: { imported?: number }, preview: StockImportRow[]) => ({
  title: settingsDataToolsText("settings-data-tools.importSuccessful"),
  description: settingsDataToolsText("settings-data-tools.importedInventoryItems", {
    imported: String(response.imported || preview.length),
  }),
});

/** What the template is for. */
const templateDownloadedMessage = () => ({
  title: settingsDataToolsText("settings-data-tools.templateDownloaded"),
  description: settingsDataToolsText("settings-data-tools.useThisTemplateTo"),
});

/** File parsing, validation and upload for the Import Stock dialog. Owns all of its own state. */
export function useStockImport(locationId: string): StockImportController {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const modeApiRequest = getApiRequest(useAppMode());
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StockImportRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  const refuse = (title: string, description: string) => toast({ title, description, variant: "destructive" });

  const downloadTemplate = async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const template = [
      { Item_barcode: "ITEM-001", stockGroupCode: "GRP01", quantity: "100", rate: "50.00", value: "5000.00" },
      { Item_barcode: "ITEM-002", stockGroupCode: "GRP02", quantity: "50", rate: "100.00", value: "5000.00" },
    ];
    const worksheet = utils.json_to_sheet(template);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Stock Import");
    await writeFile(workbook, "stock_import_template.xlsx");
    toast(templateDownloadedMessage());
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const { read, utils } = await import("@/lib/excelHelper");
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    setErrors([]);
    setPreview([]);
    setIsComplete(false);

    try {
      const data = await selectedFile.arrayBuffer();
      const workbook = await read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = utils.sheet_to_json<Record<string, unknown>>(worksheet);

      if (jsonData.length === 0) {
        refuse(t("settings-data-tools.emptyFile"), t("settings-data-tools.theExcelFileIs"));
        return;
      }

      const headerRow = utils.sheet_to_json<string[]>(worksheet, { header: 1 })[0] || [];
      const columns = headerRow.map((header) => String(header || "").trim());
      const requiredColumns = ["Item_barcode", "quantity", "rate", "value"];
      const missingColumns = requiredColumns.filter((column) => !columns.includes(column));
      if (missingColumns.length > 0) {
        refuse(t("settings-data-tools.missingRequiredColumns"), expectedColumnsText(requiredColumns));
        return;
      }

      const { rows, errors: rowErrors } = validateStockImportRows(jsonData);
      setPreview(rows);
      setErrors(rowErrors);
    } catch {
      refuse(t("settings-data-tools.errorReadingFile"), t("settings-data-tools.pleaseEnsureValidExcel"));
    }
  };

  const submit = async () => {
    if (!locationId) {
      refuse(t("settings-data-tools.noLocationSelected"), t("settings-data-tools.pleaseSelectALocation"));
      return;
    }
    if (errors.length > 0) {
      refuse(t("settings-data-tools.cannotImport"), t("settings-data-tools.pleaseFixValidationErrors"));
      return;
    }

    setIsImporting(true);
    try {
      const res = await modeApiRequest("POST", `/api/locations/${locationId}/import-inventory`, { items: preview });
      const response = await res.json();
      void queryClient.invalidateQueries({ queryKey: [`/api/locations/${locationId}/inventory`] });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      setIsComplete(true);
      toast(stockImportedMessage(response, preview));
    } catch (error: unknown) {
      refuse(
        t("settings-data-tools.importFailed2"),
        error instanceof Error ? error.message : t("settings-data-tools.failedToImport")
      );
    } finally {
      setIsImporting(false);
    }
  };

  const reset = () => {
    setFile(null);
    setPreview([]);
    setErrors([]);
    setIsComplete(false);
  };

  return { file, preview, errors, isImporting, isComplete, downloadTemplate, handleFileChange, submit, reset };
}

/** Row rules for the stock import sheet (row numbers are 1-based with the header on row 1). */
export function validateStockImportRows(jsonData: Record<string, unknown>[]) {
  const errors: string[] = [];
  const rows: StockImportRow[] = [];
  jsonData.forEach((row, index: number) => {
    const rowNumber = index + 2;
    if (!row.Item_barcode || String(row.Item_barcode).trim() === "") {
      errors.push(settingsDataToolsText("settings-data-tools.rowItemBarcodeIs", { rowNumber: String(rowNumber) }));
      return;
    }
    const quantity = parseNumericText(String(row.quantity ?? "0"));
    const rate = parseNumericText(String(row.rate ?? "0"));
    const value = parseNumericText(String(row.value ?? "0"));
    if (!quantity) {
      errors.push(settingsDataToolsText("settings-data-tools.rowQuantityMustBe", { rowNumber: String(rowNumber) }));
      return;
    }
    if (rate === null || rate < 0) {
      errors.push(settingsDataToolsText("settings-data-tools.rowRateMustBe", { rowNumber: String(rowNumber) }));
      return;
    }
    if (value === null) {
      errors.push(settingsDataToolsText("settings-data-tools.rowValueMustBe", { rowNumber: String(rowNumber) }));
      return;
    }
    rows.push({
      Item_barcode: String(row.Item_barcode).trim(),
      stockGroupCode: row.stockGroupCode ? String(row.stockGroupCode).trim() : undefined,
      quantity: String(quantity),
      rate: String(rate),
      value: String(value),
    });
  });
  return { rows, errors };
}
