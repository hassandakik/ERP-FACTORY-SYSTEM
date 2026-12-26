// Extracted from ./useRetailSupplierImportSave.ts
import { sizeLimitLabel, spreadsheetImportLimitBytes } from "@shared/fileSizePolicy";
import { parseRetailSupplierSpreadsheetFile } from "./retailSupplierImportSpreadsheet";
import { useRetailSupplierImportForm } from "./useRetailSupplierImportForm";
import { retailText } from "@/i18n/catalog/retail";

export function useRetailSupplierImportSpreadsheet({
  selectedCompany,
  setBusy,
  setFileError,
  setFileName,
  setImportKey,
  setPostingError,
  setPurchaseResult,
  setRows,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useRetailSupplierImportForm>>,
  | "selectedCompany"
  | "setBusy"
  | "setFileError"
  | "setFileName"
  | "setImportKey"
  | "setPostingError"
  | "setPurchaseResult"
  | "setRows"
  | "toast"
>) {
  const handleSpreadsheet = async (file?: File) => {
    setFileName("");
    setRows([]);
    setFileError("");
    setPurchaseResult(null);
    setPostingError("");
    setImportKey(`retail-supplier-${crypto.randomUUID()}`);
    if (!file) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) {
      setFileError(retailText("retail.chooseAnXlsxOr"));
      return;
    }
    if (file.size > spreadsheetImportLimitBytes(selectedCompany?.role)) {
      setFileError(
        retailText("retail.spreadsheetMustBeOr", {
          sizeLimitLabel: sizeLimitLabel(spreadsheetImportLimitBytes(selectedCompany?.role)),
        })
      );
      return;
    }
    setBusy(true);
    try {
      const parsed = await parseRetailSupplierSpreadsheetFile(file);
      setRows(parsed);
      setFileName(file.name);
      const invalid = parsed.filter((row) => row.errors.length).length;
      toast({
        title: invalid
          ? retailText("retail.spreadsheetNeedsCorrections")
          : retailText("retail.spreadsheetPreviewReady"),
        description: invalid
          ? retailText("retail.rowSHaveValidation", { invalid })
          : retailText("retail.rowSCheckedNo", { count: String(parsed.length) }),
      });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : retailText("retail.couldNotReadSpreadsheet"));
    } finally {
      setBusy(false);
    }
  };
  return { handleSpreadsheet };
}
