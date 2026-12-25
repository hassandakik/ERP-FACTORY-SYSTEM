import { errorToast } from "@/lib/errorToast";
// Extracted from ./useSupplierProformasState.tsx
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import type { ClientErrorLike } from "@/lib/clientError";
import { getErrorDetails } from "@shared/errorUtils";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useSupplierProformasData, type ProformaLine } from "./useSupplierProformasData";
import { API } from "@/lib/api/endpoints";
import { supplierProformasText as t } from "@/i18n/catalog/supplier-proformas";

export function useSupplierProformasImportExport({
  importTarget,
  selectedProformaId,
  setEditLineData,
  setEditingLineId,
  supplierId,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useSupplierProformasData>>,
  "importTarget" | "selectedProformaId" | "setEditLineData" | "setEditingLineId" | "supplierId" | "toast"
>) {
  const importLinesMutation = useRecordChangeMutation({
    mutationFn: async ({ proformaId, lines }: { proformaId: number; lines: unknown[] }) => {
      const res = await apiRequest("POST", `/api/suppliers/${supplierId}/proformas/${proformaId}/import-lines`, {
        lines,
      });
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({
        queryKey: [API.suppliers.list.path, supplierId, "proformas", selectedProformaId],
      });
      toast({
        title: t("supplier-proformas.importComplete"),
        description: t("supplier-proformas.linesImported", { imported: String(data.imported) }),
      });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast(errorToast(t("supplier-proformas.importError"), e.message));
    },
  });

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !importTarget) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const XLSX = await import("@/lib/excelHelper");
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = await XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws);
        /** Parse a human-entered decimal from Excel into a plain number, 0 on failure. */
        const parseExcelNum = (v: unknown): number => {
          const raw = String(v ?? "").trim();
          const stripped = raw.replace(/^[^0-9\-(]+/, "").replace(/[^0-9.]+$/, "");
          const noCommas = stripped.replace(/,(?=\d{3}(?:[,.]|$))/g, "");
          if (!/^-?\d+(\.\d+)?$/.test(noCommas)) return 0;
          const n = parseFloat(noCommas);
          return isFinite(n) ? n : 0;
        };
        const lines = rows
          .map((r) => ({
            barcode: String(r.Barcode || r.barcode || "").trim(),
            itemName: String(r["Item Name"] || r.itemName || r.Name || "").trim(),
            qty: Math.max(0, Math.trunc(parseExcelNum(r.Qty ?? r.qty ?? r.Quantity))),
            weightPerBale: String(parseExcelNum(r["Weight per Bale"] ?? r.weightPerBale ?? r.Weight)),
            pricePerBale: String(parseExcelNum(r["Price per Bale"] ?? r.pricePerBale ?? r.Price)),
          }))
          .filter((l) => l.barcode);
        if (lines.length === 0) {
          toast(errorToast(t("supplier-proformas.noDataFound"), t("supplier-proformas.checkExcelColumns")));
          return;
        }
        importLinesMutation.mutate({ proformaId: importTarget, lines });
      } catch (err) {
        toast(errorToast(t("supplier-proformas.parseError"), getErrorDetails(err).message));
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = "";
  };

  const downloadTemplate = async () => {
    const XLSX = await import("@/lib/excelHelper");
    const ws = XLSX.utils.aoa_to_sheet([
      ["Barcode", "Item Name", "Qty", "Weight per Bale", "Price per Bale"],
      ["SAMPLE001", "Sample Item", 10, 45, 25.5],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Proforma");
    await XLSX.writeFile(wb, "proforma_template.xlsx");
  };

  const exportProformaExcel = async () => {
    try {
      await downloadFromUrl(`/api/suppliers/${supplierId}/proformas/${selectedProformaId}/export-excel`, {
        fileName: exportFileName(`supplier proforma ${selectedProformaId}`, "xlsx"),
      });
    } catch (error) {
      toast(
        errorToast(
          t("supplier-proformas.exportFailed"),
          error instanceof Error ? error.message : t("supplier-proformas.pleaseTryAgain")
        )
      );
    }
  };

  const startEdit = (line: ProformaLine) => {
    setEditingLineId(line.id);
    setEditLineData({
      barcode: line.barcode,
      itemName: line.itemName,
      qty: String(line.qty),
      weightPerBale: line.weightPerBale,
      pricePerBale: line.pricePerBale,
    });
  };
  return { downloadTemplate, exportProformaExcel, handleFileImport, startEdit };
}
