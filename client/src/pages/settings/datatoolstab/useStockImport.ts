import { parseNumericText } from "@/components/ui/numeric-input-value";
import { useState, type ChangeEvent } from "react";
import { useAppMode } from "@/contexts/AppModeContext";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { getApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import type { StockImportRow } from "./types";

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

/** File parsing, validation and upload for the Import Stock dialog. Owns all of its own state. */
export function useStockImport(locationId: string): StockImportController {
  const { toast } = useToast();
  const modeApiRequest = getApiRequest(useAppMode());
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StockImportRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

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
    toast({ title: "Template Downloaded", description: "Use this template to import stock" });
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
        toast({ title: "Empty File", description: "The Excel file is empty.", variant: "destructive" });
        return;
      }

      const headerRow = utils.sheet_to_json<string[]>(worksheet, { header: 1 })[0] || [];
      const columns = headerRow.map((header) => String(header || "").trim());
      const requiredColumns = ["Item_barcode", "quantity", "rate", "value"];
      const missingColumns = requiredColumns.filter((column) => !columns.includes(column));
      if (missingColumns.length > 0) {
        toast({
          title: "Missing Required Columns",
          description: `Expected: ${requiredColumns.join(", ")}. Download template for format.`,
          variant: "destructive",
        });
        return;
      }

      const { rows, errors: rowErrors } = validateStockImportRows(jsonData);
      setPreview(rows);
      setErrors(rowErrors);
    } catch {
      toast({ title: "Error Reading File", description: "Please ensure valid Excel file.", variant: "destructive" });
    }
  };

  const submit = async () => {
    if (!locationId) {
      toast({ title: "No Location Selected", description: "Please select a location first", variant: "destructive" });
      return;
    }
    if (errors.length > 0) {
      toast({ title: "Cannot Import", description: "Please fix validation errors first", variant: "destructive" });
      return;
    }

    setIsImporting(true);
    try {
      const res = await modeApiRequest("POST", `/api/locations/${locationId}/import-inventory`, { items: preview });
      const response = await res.json();
      void queryClient.invalidateQueries({ queryKey: [`/api/locations/${locationId}/inventory`] });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      setIsComplete(true);
      toast({
        title: "Import Successful",
        description: `Imported ${response.imported || preview.length} inventory items`,
      });
    } catch (error: unknown) {
      toast({
        title: "Import Failed",
        description: error instanceof Error ? error.message : "Failed to import",
        variant: "destructive",
      });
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
      errors.push(`Row ${rowNumber}: Item_barcode is required`);
      return;
    }
    const quantity = parseNumericText(String(row.quantity ?? "0"));
    const rate = parseNumericText(String(row.rate ?? "0"));
    const value = parseNumericText(String(row.value ?? "0"));
    if (!quantity) {
      errors.push(`Row ${rowNumber}: Quantity must be a non-zero number (negative quantities are allowed)`);
      return;
    }
    if (rate === null || rate < 0) {
      errors.push(`Row ${rowNumber}: Rate must be >= 0`);
      return;
    }
    if (value === null) {
      errors.push(`Row ${rowNumber}: Value must be a number`);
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
