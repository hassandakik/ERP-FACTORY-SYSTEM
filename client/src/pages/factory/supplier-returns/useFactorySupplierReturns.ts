// Extracted from ./FactorySupplierReturns.tsx to keep that module under the source-size cap.
import Decimal from "decimal.js";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { buildPostedSupplierReturnWorkbook, type PostedSupplierReturnRow } from "./erpSupplierReturnPostedWorkbook";
import { useFactorySupplierReturnsData, type HistoryRow } from "./useFactorySupplierReturnsData";
import { useFactorySupplierReturnsFileActions } from "./useFactorySupplierReturnsFileActions";
export const money = (v: string | number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(v));
export function useFactorySupplierReturns() {
  const factorySupplierReturnsData = useFactorySupplierReturnsData();
  const {
    language,
    copy,
    toast,
    sourceFile,
    setSourceFile,
    manualCode,
    setManualCode,
    manualQty,
    setManualQty,
    supplierId,
    setSupplierId,
    previewSupplierId,
    setPreviewSupplierId,
    exporting,
    setExporting,
    exportingBatch,
    setExportingBatch,
    suppliers,
    requestKey,
    setRequestKey,
    rawRows,
    setRawRows,
    preview,
    setPreview,
    setAllocations,
    reason,
    setReason,
    returnDate,
    setReturnDate,
    confirm,
    setConfirm,
    busy,
    setBusy,
    receipt,
    setReceipt,
    selectedBatch,
    setSelectedBatch,
    detailRows,
    setDetailRows,
    history,
    combined,
    ready,
    totalBales,
    changeAllocation,
    addAllocation,
    removeAllocation,
    addManual,
  } = factorySupplierReturnsData;

  const factorySupplierReturnsFileActions = useFactorySupplierReturnsFileActions({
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
  });
  const { exportPreview, downloadTemplate, upload, mapRows } = factorySupplierReturnsFileActions;
  async function openBatch(id: number) {
    if (selectedBatch === id) {
      setSelectedBatch(null);
      return;
    }
    try {
      const detail = (await (await apiRequest("GET", `/api/erp/supplier-returns/history/${id}`)).json()) as {
        rows: typeof detailRows;
      };
      setDetailRows(detail.rows);
      setSelectedBatch(id);
    } catch (e) {
      toast({ title: copy.historyFailed, description: (e as Error).message, variant: "destructive" });
    }
  }
  async function exportPostedBatch(batch: HistoryRow) {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    if (exportingBatch !== null || busy) return;
    setExportingBatch(batch.id);
    try {
      const details = (await (await apiRequest("GET", `/api/erp/supplier-returns/history/${batch.id}`)).json()) as {
        rows: PostedSupplierReturnRow[];
      };
      const wb = utils.book_new();
      buildPostedSupplierReturnWorkbook(
        wb,
        {
          id: batch.id,
          returnDate: batch.returnDate,
          fileName: batch.fileName,
          reason: batch.reason,
          totalQty: batch.totalQty,
          supplierCreditUsd: batch.supplierCreditUsd,
          inventoryReductionUsd: batch.inventoryReductionUsd,
        },
        details.rows,
        language
      );
      await writeFile(wb, `ERP_Supplier_Return_Batch_${batch.id}.xlsx`);
      toast({ title: copy.exported });
    } catch (e) {
      toast({ title: copy.exportFailed, description: (e as Error).message, variant: "destructive" });
    } finally {
      setExportingBatch(null);
    }
  }
  async function post() {
    if (!ready || !confirm || busy) return;
    setBusy(true);
    try {
      const totals = new Map<number, Decimal>();
      for (const entry of combined.entries) {
        for (const { allocation } of entry.lines) {
          totals.set(
            allocation.offloadItemId,
            (totals.get(allocation.offloadItemId) ?? new Decimal(0)).plus(allocation.quantity)
          );
        }
      }
      const lines = [...totals].map(([offloadItemId, qty]) => ({ offloadItemId, quantity: qty.toFixed(3) }));
      const response = (await (
        await apiRequest("POST", "/api/erp/supplier-returns/commit", {
          lines,
          requestedRows: combined.entries.map((entry) => ({
            code: preview.find((row) => row.row === entry.row.row)?.code ?? "",
            quantity: entry.row.quantity,
            allocations: entry.lines.map(({ allocation }) => ({
              offloadItemId: allocation.offloadItemId,
              quantity: allocation.quantity,
            })),
          })),
          supplierId,
          requestKey,
          returnDate,
          reason,
          fileName: sourceFile,
        })
      ).json()) as { id: number; totalQty: string; replayed: boolean };
      setReceipt(response);
      setConfirm(false);
      setRequestKey(crypto.randomUUID());
      await queryClient.invalidateQueries();
      toast({
        title: copy.success,
        description: [copy.batch, `#${response.id}:`, response.totalQty, copy.balesPosted].join(" "),
      });
    } catch (e) {
      toast({ title: copy.postFailed, description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }
  return {
    copy,
    downloadTemplate,
    sourceFile,
    upload,
    mapRows,
    busy,
    rawRows,
    suppliers,
    supplierId,
    receipt,
    setSupplierId,
    setPreview,
    setAllocations,
    setPreviewSupplierId,
    setConfirm,
    setRequestKey,
    manualCode,
    setManualCode,
    addManual,
    manualQty,
    setManualQty,
    setRawRows,
    setSourceFile,
    returnDate,
    setReturnDate,
    reason,
    setReason,
    setReceipt,
    preview,
    combined,
    totalBales,
    exporting,
    exportPreview,
    previewSupplierId,
    changeAllocation,
    removeAllocation,
    addAllocation,
    ready,
    confirm,
    post,
    history,
    selectedBatch,
    openBatch,
    exportingBatch,
    exportPostedBatch,
    detailRows,
  };
}
