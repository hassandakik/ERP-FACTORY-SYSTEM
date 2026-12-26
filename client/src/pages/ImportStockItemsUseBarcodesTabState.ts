// Extracted from ./ImportStockItems.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { downloadBlob } from "@/lib/downloadBlob";
import type { BarcodeRow } from "./useNewItemsTabState";
import { importStockItemsText as text } from "@/i18n/catalog/import-stock-items";
import { doneToast, errorToast } from "@/lib/errorToast";

export function useBarcodesTabState() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<BarcodeRow[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    skipped: number;
    notFound: number;
    notFoundCodes: string[];
  } | null>(null);

  const downloadTemplate = async () => {
    const { ExcelJS } = await import("@/lib/excelHelper");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Barcodes");
    ws.columns = [
      { header: "Item Code", key: "itemCode", width: 20 },
      { header: "Barcode", key: "barcode", width: 30 },
    ];
    ws.getRow(1).font = { bold: true };
    ws.addRow({ itemCode: "ITEM001", barcode: "6291041500213" });
    ws.addRow({ itemCode: "ITEM001", barcode: "6291041500220" });
    ws.addRow({ itemCode: "ITEM002", barcode: "5000112637922" });
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    downloadBlob(blob, "barcode_import_template.xlsx");
    toast(
      doneToast(text("import-stock-items.templateDownloaded"), text("import-stock-items.fillInItemCodeAndBarcode"))
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.currentTarget.value = "";
    // Load ExcelJS only after the input is reset: React clears currentTarget once the handler awaits.
    const { read, utils } = await import("@/lib/excelHelper");
    setFile(f);
    setResult(null);
    try {
      const data = await f.arrayBuffer();
      const workbook = await read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = utils.sheet_to_json(worksheet);

      if (jsonData.length === 0) {
        toast(errorToast(text("import-stock-items.emptyFile"), text("import-stock-items.theFileHasNo")));
        return;
      }

      // Detect columns (case-insensitive)
      const firstRow = jsonData[0];
      const keys = Object.keys(firstRow);
      const itemCodeKey = keys.find((k) => k.toLowerCase().replace(/[\s_]/g, "") === "itemcode") ?? keys[0];
      const barcodeKey = keys.find((k) => k.toLowerCase() === "barcode") ?? keys[1];

      if (!itemCodeKey || !barcodeKey) {
        toast(errorToast(text("import-stock-items.columnNotFound"), text("import-stock-items.expectedItemCodeAnd")));
        return;
      }

      const seen = new Set<string>();
      const parsed: BarcodeRow[] = jsonData.map((row) => {
        const itemCode = String(row[itemCodeKey] || "").trim();
        const barcode = String(row[barcodeKey] || "").trim();
        const key = `${itemCode.toLowerCase()}|${barcode.toLowerCase()}`;
        let status: BarcodeRow["status"] = "ok";
        if (!itemCode || !barcode) status = "empty";
        else if (seen.has(key)) status = "duplicate";
        else seen.add(key);
        return { itemCode, barcode, status };
      });

      setRows(parsed);
      toast(doneToast(text("import-stock-items.fileLoaded"), loadedRowsSummary(parsed)));
    } catch {
      toast(errorToast(text("import-stock-items.errorReadingFile"), text("import-stock-items.pleaseEnsureTheFile")));
    }
  };

  const handleImport = async () => {
    const validRows = rows.filter((r) => r.status === "ok");
    if (validRows.length === 0) {
      toast(errorToast(text("import-stock-items.nothingToImport"), text("import-stock-items.noValidRowsFound")));
      return;
    }
    setIsProcessing(true);
    try {
      const response = await apiRequest("POST", "/api/stock-items/import-barcodes", {
        rows: validRows.map((r) => ({ itemCode: r.itemCode, barcode: r.barcode })),
      });
      const res = (await response.json()) as {
        imported: number;
        skipped: number;
        notFound: number;
        notFoundCodes: string[];
      };
      setResult(res);
      toast({
        title: text("import-stock-items.importComplete"),
        description: text("import-stock-items.barcodesAdded", {
          imported: res.imported,
          value: res.skipped ? text("import-stock-items.skippedAlreadyExist", { skipped: res.skipped }) : "",
          value2: res.notFound ? text("import-stock-items.itemCodeSNot2", { notFound: res.notFound }) : "",
        }),
        variant: res.notFound > 0 ? "destructive" : "default",
      });
    } catch (error) {
      toast(errorToast(text("import-stock-items.importFailed"), getErrorDetails(error).message));
    } finally {
      setIsProcessing(false);
    }
  };

  const validCount = rows.filter((r) => r.status === "ok").length;
  return {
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
  };
}

function loadedRowsSummary(rows: BarcodeRow[]): string {
  const count = (status: BarcodeRow["status"]) => rows.filter((row) => row.status === status).length;
  const duplicates = count("duplicate");
  const empty = count("empty");
  return text("import-stock-items.validRows", {
    valid: count("ok"),
    value: duplicates ? text("import-stock-items.duplicateRows", { count: duplicates }) : "",
    value2: empty ? text("import-stock-items.empty3", { empty }) : "",
  });
}
