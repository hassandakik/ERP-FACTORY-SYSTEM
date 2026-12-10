// Extracted from ./useFactorySupplierReturns.ts
import { apiRequest } from "@/lib/queryClient";
import { buildErpSupplierReturnMatchWorkbook } from "./erpSupplierReturnMatchWorkbook";
import { isValidSupplierReturnQuantity } from "./supplierReturnQuantityValidation";
import type { useFactorySupplierReturnsData } from "./useFactorySupplierReturnsData";
import { type PreviewRow } from "./useFactorySupplierReturnsData";

function excelCode(row: Record<string, unknown>, names: string[]) {
  const entry = Object.entries(row).find(([key]) =>
    names.includes(
      key
        .toLowerCase()
        .trim()
        .replace(/[ _-]+/g, "")
    )
  );
  return entry?.[1];
}

export function useFactorySupplierReturnsFileActions({
  preview,
  busy,
  exporting,
  previewSupplierId,
  supplierId,
  setExporting,
  suppliers,
  sourceFile,
  language,
  combined,
  toast,
  copy,
  setPreview,
  setPreviewSupplierId,
  setAllocations,
  setConfirm,
  setReceipt,
  setRawRows,
  setSourceFile,
  setRequestKey,
  setBusy,
  rawRows,
}: Pick<
  ReturnType<typeof useFactorySupplierReturnsData>,
  | "preview"
  | "busy"
  | "exporting"
  | "previewSupplierId"
  | "supplierId"
  | "setExporting"
  | "suppliers"
  | "sourceFile"
  | "language"
  | "combined"
  | "toast"
  | "copy"
  | "setPreview"
  | "setPreviewSupplierId"
  | "setAllocations"
  | "setConfirm"
  | "setReceipt"
  | "setRawRows"
  | "setSourceFile"
  | "setRequestKey"
  | "setBusy"
  | "rawRows"
>) {
  async function exportPreview() {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    if (!preview.length || busy || exporting || previewSupplierId !== supplierId) return;
    setExporting(true);
    try {
      const wb = utils.book_new();
      buildErpSupplierReturnMatchWorkbook(wb, {
        supplierName: suppliers.data?.rows.find((x) => x.id === supplierId)?.name,
        fileName: sourceFile || undefined,
        language,
        entries: combined.entries.flatMap((entry) => {
          const lines = entry.lines.map((line) => ({
            row: entry.row.row,
            code: preview.find((p) => p.row === entry.row.row)?.code ?? "",
            quantity: line.allocation.quantity,
            requestedQuantity: entry.row.quantity,
            status: entry.valid && combined.valid ? "matched" : "review-allocation",
            candidate: line.candidate,
            valid:
              entry.valid &&
              line.valid &&
              !!line.candidate &&
              !combined.overSources.has(line.candidate.offloadItemId) &&
              !combined.overStock.has(line.candidate.locationId + ":" + line.candidate.stockItemId),
          }));
          return lines.length
            ? lines
            : [
                {
                  row: entry.row.row,
                  code: preview.find((p) => p.row === entry.row.row)?.code ?? "",
                  quantity: entry.row.quantity,
                  requestedQuantity: entry.row.quantity,
                  status: "unallocated",
                  candidate: undefined,
                  valid: false,
                },
              ];
        }),
      });
      await writeFile(wb, "ERP_Supplier_Return_Container_Matches.xlsx");
      toast({ title: copy.exported, description: copy.exportPreviewNote });
    } catch (e) {
      toast({ title: copy.exportFailed, description: (e as Error).message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  }

  async function downloadTemplate() {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const wb = utils.book_new();
    utils.book_append_sheet(
      wb,
      utils.json_to_sheet([
        { article_code: "ITEM001", qty: 2 },
        { article_code: "ITEM002", qty: 1 },
      ]),
      "Supplier Returns"
    );
    await writeFile(wb, "supplier_return_template.xlsx");
  }
  async function upload(file?: File) {
    const { read, utils } = await import("@/lib/excelHelper");
    if (!file) return;
    setPreview([]);
    setPreviewSupplierId(null);
    setAllocations({});
    setConfirm(false);
    setReceipt(null);
    setRawRows([]);
    setSourceFile(file.name);
    setRequestKey(crypto.randomUUID());
    try {
      const wb = await read(await file.arrayBuffer());
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) throw new Error(copy.workbookMissing);
      const rows = utils.sheet_to_json(sheet) as Record<string, unknown>[];
      if (!rows.length || rows.length > 1000) throw new Error(copy.workbookRows);
      const parsed = rows.map((row, index) => {
        const code = String(excelCode(row, ["articlecode", "code", "itemcode", "barcode"]) ?? "").trim();
        const quantity = String(excelCode(row, ["qty", "quantity", "bales"]) ?? "").trim();
        if (!code || !isValidSupplierReturnQuantity(quantity) || Number(quantity) <= 0)
          throw new Error([copy.rowInvalid, index + 2].join(" "));
        return { code, quantity };
      });
      setRawRows(parsed);
      toast({
        title: copy.readTitle,
        description: [parsed.length, copy.readBody].join(" "),
      });
    } catch (e) {
      toast({ title: copy.invalidExcel, description: (e as Error).message, variant: "destructive" });
    }
  }
  async function mapRows() {
    setBusy(true);
    setConfirm(false);
    setReceipt(null);
    setPreview([]);
    setPreviewSupplierId(null);
    try {
      const result = (await (
        await apiRequest("POST", "/api/erp/supplier-returns/preview", { rows: rawRows, supplierId })
      ).json()) as { rows: PreviewRow[]; supplierId: number | null };
      setPreview(result.rows);
      setPreviewSupplierId(result.supplierId);
      setAllocations(
        Object.fromEntries(
          result.rows.map((row) => [
            row.row,
            row.allocations ??
              (row.suggestedOffloadItemId
                ? [{ offloadItemId: row.suggestedOffloadItemId, quantity: row.quantity }]
                : []),
          ])
        )
      );
      toast({
        title: copy.mappedTitle,
        description: copy.mappedBody,
      });
    } catch (e) {
      toast({ title: copy.mapFailed, description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }
  return { exportPreview, downloadTemplate, upload, mapRows };
}
