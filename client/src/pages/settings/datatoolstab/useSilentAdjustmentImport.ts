import { useRef, useState, type RefObject } from "react";
import { useToast } from "@/hooks/use-toast";
import { exportFileName } from "@/lib/exportFile";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { parseNumericText } from "@/components/ui/numeric-input-value";
import type { DataToolsLocation, DataToolsStockItem, LocationInventoryRow, SilentImportRow } from "./types";

export interface SilentAdjustmentImportInput {
  locationId: string;
  locations: DataToolsLocation[];
  stockItems: DataToolsStockItem[];
  locationInventory: LocationInventoryRow[];
  /** Shared "applying" flag of the silent production dialog. */
  setApplying: (applying: boolean) => void;
  /** Called with the number of applied lines once the import has been posted. */
  onApplied: (appliedCount: number) => void;
}

export interface SilentAdjustmentImportController {
  preview: SilentImportRow[];
  setPreview: (rows: SilentImportRow[]) => void;
  isLoading: boolean;
  fileRef: RefObject<HTMLInputElement | null>;
  downloadTemplate: () => Promise<void>;
  handleFile: (file: File) => Promise<void>;
  exportExcel: () => Promise<void>;
  exportPdf: () => Promise<void>;
  apply: () => Promise<void>;
}

/** Excel import mode of the silent production / consumption dialog. */
export function useSilentAdjustmentImport({
  locationId,
  locations,
  stockItems,
  locationInventory,
  setApplying,
  onApplied,
}: SilentAdjustmentImportInput): SilentAdjustmentImportController {
  const { toast } = useToast();
  const [preview, setPreview] = useState<SilentImportRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = async () => {
    await writeSilentAdjustmentTemplate();
    toast({ title: "Template Downloaded" });
  };

  const handleFile = async (file: File) => {
    const { readFile, utils } = await import("@/lib/excelHelper");
    setIsLoading(true);
    try {
      const workbook = await readFile(file);
      const worksheet = workbook.getWorksheet(1);
      if (!worksheet) {
        toast({ title: "Import failed", description: "Could not read worksheet", variant: "destructive" });
        return;
      }
      const rows = utils.sheet_to_json<SilentAdjustmentSheetRow>(worksheet);
      setPreview(buildSilentImportPreview(rows, stockItems, locationInventory));
    } catch (error: unknown) {
      toast({
        title: "Parse Error",
        description: error instanceof Error ? error.message : "Failed to read file",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const exportExcel = () => exportSilentPreviewExcel(preview);
  const exportPdf = () =>
    exportSilentPreviewPdf(preview, locations.find((location) => String(location.id) === locationId)?.name || "");

  const apply = async () => {
    const valid = preview.filter((row) => row.stockItemId !== null && row.status !== "not_found");
    const productions = valid.filter((row) => row.change > 0);
    const consumptions = valid.filter((row) => row.change < 0);
    if (valid.length === 0) return;
    setApplying(true);
    try {
      let totalApplied = 0;
      if (productions.length > 0) {
        const res = await apiRequest("POST", "/api/inventory/silent-production", {
          locationId,
          type: "Production",
          items: productions.map((row) => ({
            stockItemId: String(row.stockItemId),
            quantity: String(Math.abs(row.change)),
            rate: String(row.rate),
          })),
        });
        const data = await res.json();
        totalApplied += data.applied || productions.length;
        // Already posted: a retry after a failed consumption must not add this stock again.
        setPreview(preview.filter((row) => !productions.includes(row)));
      }
      if (consumptions.length > 0) {
        const res = await apiRequest("POST", "/api/inventory/silent-production", {
          locationId,
          type: "Consumption",
          items: consumptions.map((row) => ({
            stockItemId: String(row.stockItemId),
            quantity: String(Math.abs(row.change)),
            rate: "0",
          })),
        });
        const data = await res.json();
        totalApplied += data.applied || consumptions.length;
      }
      onApplied(totalApplied);
      setPreview([]);
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
    } catch (error: unknown) {
      toast({
        title: "Import failed",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setApplying(false);
    }
  };

  return { preview, setPreview, isLoading, fileRef, downloadTemplate, handleFile, exportExcel, exportPdf, apply };
}

type SilentAdjustmentSheetRow = {
  Code?: unknown;
  Name?: unknown;
  "Qty Change"?: unknown;
  "Item Name"?: unknown;
  Change?: unknown;
  Rate?: unknown;
};

/** Match sheet rows to stock items (by code, then by name) and project the new quantity. */
export function buildSilentImportPreview(
  rows: SilentAdjustmentSheetRow[],
  stockItems: DataToolsStockItem[],
  locationInventory: LocationInventoryRow[]
): SilentImportRow[] {
  const getCurrentQty = (stockItemId: number): number => {
    const locationRow = locationInventory.find((inventory) => inventory.stockItemId === stockItemId);
    return locationRow ? parseFloat(locationRow.quantity || "0") : 0;
  };
  return rows
    .filter((row) => row.Code !== undefined || row.Name !== undefined || row["Item Name"] !== undefined)
    .map((row) => {
      const code = String(row.Code ?? "").trim();
      const name = String(row.Name ?? row["Item Name"] ?? "").trim();
      const change = parseNumericText(String(row["Qty Change"] ?? row.Change ?? "0")) ?? 0;
      const rate = parseNumericText(String(row.Rate ?? "0")) ?? 0;

      let matched = code ? stockItems.find((item) => item.code?.toLowerCase() === code.toLowerCase()) : undefined;
      if (!matched && name) {
        matched = stockItems.find((item) => item.name.toLowerCase() === name.toLowerCase());
      }

      if (!matched) {
        return {
          rawCode: code,
          rawName: name,
          stockItemId: null,
          stockItemName: name || code || "Unknown",
          currentQty: 0,
          change,
          newQty: Math.max(0, change),
          rate,
          status: "not_found" as const,
        };
      }

      const currentQty = getCurrentQty(matched.id);
      const newQty = currentQty + change;
      const status: SilentImportRow["status"] = newQty <= 0 ? "to_zero" : "ok";
      return {
        rawCode: code,
        rawName: name,
        stockItemId: matched.id,
        stockItemName: matched.name,
        currentQty,
        change,
        newQty: Math.max(0, newQty),
        rate,
        status,
      };
    });
}

async function writeSilentAdjustmentTemplate(): Promise<void> {
  const { utils, writeFile } = await import("@/lib/excelHelper");
  const workbook = utils.book_new();
  const worksheet = workbook.addWorksheet("Silent Adjustment");
  worksheet.addRow(["Code", "Name", "Qty Change", "Rate"]);
  worksheet.getRow(1).font = { bold: true };
  worksheet.getColumn(1).width = 16;
  worksheet.getColumn(2).width = 36;
  worksheet.getColumn(3).width = 14;
  worksheet.getColumn(4).width = 12;
  worksheet.addRow(["ABC123", "Example Item A", 50, 10.5]);
  worksheet.addRow(["XYZ456", "Example Item B", -20, ""]);
  worksheet.getRow(2).font = { italic: true, color: { argb: "FF999999" } };
  worksheet.getRow(3).font = { italic: true, color: { argb: "FF999999" } };
  await writeFile(workbook, "silent_adjustment_template.xlsx");
}

/** The preview's matched lines as an Excel sheet. */
async function exportSilentPreviewExcel(preview: SilentImportRow[]): Promise<void> {
  const { utils, writeFile } = await import("@/lib/excelHelper");
  const workbook = utils.book_new();
  const worksheet = workbook.addWorksheet("Adjustment");
  worksheet.addRow(["Item Name", "Qty"]);
  worksheet.getRow(1).font = { bold: true };
  for (const row of preview.filter((item) => item.status !== "not_found")) {
    worksheet.addRow([row.stockItemName, row.newQty]);
  }
  worksheet.getColumn(1).width = 36;
  worksheet.getColumn(2).width = 12;
  await writeFile(workbook, exportFileName("silent adjustment preview", "xlsx"));
}

/** The preview's matched lines as a PDF for the chosen location. */
async function exportSilentPreviewPdf(preview: SilentImportRow[], locationName: string): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const document = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  document.setFontSize(14);
  document.text("Silent Adjustment Preview", 14, 18);
  document.setFontSize(10);
  document.text(`Location: ${locationName}   Date: ${new Date().toLocaleDateString()}`, 14, 25);
  const rows = preview
    .filter((row) => row.status !== "not_found")
    .map((row, index) => [index + 1, row.stockItemName, row.newQty]);
  autoTable(document, {
    startY: 30,
    head: [["#", "Item Name", "New Qty"]],
    body: rows,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 30, 30] },
    columnStyles: { 0: { cellWidth: 12 }, 2: { cellWidth: 22, halign: "right" } },
  });
  document.save(exportFileName("silent adjustment preview", "pdf"));
}
