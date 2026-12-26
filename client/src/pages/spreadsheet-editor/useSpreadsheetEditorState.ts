// Extracted from ./SpreadsheetEditor.tsx to keep that module under the source-size cap.
import { downloadBlob } from "@/lib/downloadBlob";
import type { Sheet as FortuneSheet } from "@fortune-sheet/core";
import { ensureCelldata } from "./spreadsheetEditorModel";
import { isExcelMode, syncFortuneToXlsx } from "@/lib/excelSync";
import { defaultBlankSheets, fortuneToXlsx } from "./SpreadsheetEditorFortuneToXlsx";
import { useSpreadsheetEditorData } from "./useSpreadsheetEditorData";
import { useSpreadsheetEditorNavigation } from "./useSpreadsheetEditorNavigation";
import { spreadsheetEditorText } from "@/i18n/catalog/spreadsheet-editor";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function nativeWorkbookBytes(sheets: FortuneSheet[]): Promise<ArrayBuffer> {
  const xlsxModule = await import("xlsx-js-style");
  const XLSX = xlsxModule.default ?? xlsxModule;
  return XLSX.write(fortuneToXlsx(sheets, XLSX), { type: "array", bookType: "xlsx" });
}

export function useSpreadsheetEditorState() {
  const {
    sheetError,
    refetchSheet,
    refetchLibrary,
    libraryError,
    containerRef,
    createMutation,
    currentDataRef,
    deleteMutation,
    deleteTarget,
    editingName,
    fileInputRef,
    handleChange,
    hasInteractedRef,
    library,
    libraryLoading,
    markInteracted,
    nameInputRef,
    openSheetId,
    openedSheet,
    rawXlsxRef,
    saveStatus,
    saveUnsavedChanges,
    seqRef,
    seqTimerRef,
    setDeleteTarget,
    setEditingName,
    setOpenSheetId,
    setSheetName,
    setTempName,
    sheetLoading,
    sheetName,
    tempName,
    toast,
    updateMutation,
    workbookRef,
  } = useSpreadsheetEditorData();
  const { handleBack, handleNew, handleOpen, handleUpload } = useSpreadsheetEditorNavigation({
    containerRef,
    createMutation,
    currentDataRef,
    hasInteractedRef,
    openSheetId,
    saveStatus,
    saveUnsavedChanges,
    seqRef,
    seqTimerRef,
    setOpenSheetId,
    setSheetName,
    toast,
    workbookRef,
  });
  const { confirmRename, handleDownload, initialData, startRename } = useSpreadsheetEditorRenameAndDownload({
    currentDataRef,
    nameInputRef,
    openSheetId,
    openedSheet,
    rawXlsxRef,
    setEditingName,
    setSheetName,
    setTempName,
    sheetName,
    tempName,
    toast,
    updateMutation,
  });
  return {
    sheetError,
    refetchSheet,
    refetchLibrary,
    libraryError,
    confirmRename,
    containerRef,
    createMutation,
    deleteMutation,
    deleteTarget,
    editingName,
    fileInputRef,
    handleBack,
    handleChange,
    handleDownload,
    handleNew,
    handleOpen,
    handleUpload,
    initialData,
    library,
    libraryLoading,
    markInteracted,
    nameInputRef,
    openSheetId,
    openedSheet,
    saveStatus,
    setDeleteTarget,
    setEditingName,
    setTempName,
    sheetLoading,
    sheetName,
    startRename,
    tempName,
    workbookRef,
  };
}

function useSpreadsheetEditorRenameAndDownload({
  currentDataRef,
  nameInputRef,
  openSheetId,
  openedSheet,
  rawXlsxRef,
  setEditingName,
  setSheetName,
  setTempName,
  sheetName,
  tempName,
  toast,
  updateMutation,
}: Pick<
  Awaited<ReturnType<typeof useSpreadsheetEditorData>>,
  | "currentDataRef"
  | "nameInputRef"
  | "openSheetId"
  | "openedSheet"
  | "rawXlsxRef"
  | "setEditingName"
  | "setSheetName"
  | "setTempName"
  | "sheetName"
  | "tempName"
  | "toast"
  | "updateMutation"
>) {
  const handleDownload = async () => {
    const d = openedSheet?.data;
    const currentSheets: FortuneSheet[] =
      currentDataRef.current.length > 0
        ? currentDataRef.current
        : isExcelMode(d)
          ? d.sheets
          : Array.isArray(d)
            ? d
            : [];

    if (!rawXlsxRef.current && !currentSheets.length) return;
    try {
      // Excel mode: sync Fortune Sheet edits back into the original workbook, preserving
      // advanced features (tables, condFmt, data validation, named ranges).
      const bytes = rawXlsxRef.current
        ? await syncFortuneToXlsx(rawXlsxRef.current, currentSheets)
        : await nativeWorkbookBytes(currentSheets);
      downloadBlob(new Blob([bytes], { type: XLSX_MIME }), `${sheetName}.xlsx`);
    } catch {
      toast({ title: spreadsheetEditorText("spreadsheet-editor.exportFailed"), variant: "destructive" });
    }
  };

  const startRename = () => {
    setTempName(sheetName);
    setEditingName(true);
    setTimeout(() => nameInputRef.current?.select(), 10);
  };

  const confirmRename = () => {
    const trimmed = tempName.trim();
    if (trimmed && trimmed !== sheetName && openSheetId !== null) {
      setSheetName(trimmed);
      updateMutation.mutate({ id: openSheetId, fields: { name: trimmed } });
    }
    setEditingName(false);
  };

  // Build the initial data passed to Fortune Sheet.
  // Excel mode: use the ExcelJS-extracted sheets stored in data.sheets.
  // Native mode: use data directly (FortuneSheet[]).
  // Always run through ensureCelldata to convert dense→sparse for Fortune Sheet init.
  const initialData: FortuneSheet[] = (() => {
    if (!openedSheet?.data) return defaultBlankSheets();
    const d = openedSheet.data;
    const sheets = isExcelMode(d) ? d.sheets : Array.isArray(d) ? d : [];
    return sheets.length > 0 ? sheets.map(ensureCelldata) : defaultBlankSheets();
  })();
  return { confirmRename, handleDownload, initialData, startRename };
}
