// Extracted from ./SpreadsheetEditor.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import { excelToFortune } from "@/lib/excelImport";
import { arrayBufferToBase64 } from "@/lib/excelSync";
import { defaultBlankSheets } from "./SpreadsheetEditorFortuneToXlsx";
import { createSpreadsheetKeyHandler } from "./spreadsheetKeyboardShortcuts";
import { useSpreadsheetEditorData } from "./useSpreadsheetEditorData";

type EditorData = Awaited<ReturnType<typeof useSpreadsheetEditorData>>;

/** A new spreadsheet from an uploaded .xlsx/.xls file, keeping the original workbook bytes. */
async function uploadedWorkbook(file: File) {
  const buf = await file.arrayBuffer();
  const sheets = await excelToFortune(buf);
  const rawXlsx = arrayBufferToBase64(buf);
  const name = file.name.replace(/\.(xlsx|xls)$/i, "");
  return { name, data: { mode: "excel" as const, rawXlsx, sheets } };
}

function useSpreadsheetKeyboardShortcuts({
  openSheetId,
  containerRef,
  hasInteractedRef,
  seqRef,
  seqTimerRef,
  workbookRef,
}: Pick<EditorData, "openSheetId" | "containerRef" | "hasInteractedRef" | "seqRef" | "seqTimerRef" | "workbookRef">) {
  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  // Implemented in capture phase so we intercept before Fortune Sheet's own
  // onKeyDown handler, and preventDefault stops unwanted browser defaults.
  //
  // Shortcuts supported:
  //   Alt + =               → AutoSum (finds contiguous range above)
  //   Alt+H  →  D  →  R    → Delete selected row(s)
  //   Alt+H  →  D  →  C    → Delete selected column(s)
  //   Alt+I  →  R           → Insert row above selection
  //   Alt+I  →  C           → Insert column left of selection
  //
  // Multi-key sequences time out after 1.5 s of inactivity.
  useEffect(() => {
    if (openSheetId === null) return;

    const shortcuts = createSpreadsheetKeyHandler({ workbookRef, hasInteractedRef, seqRef, seqTimerRef });

    const el = containerRef.current;
    el?.addEventListener("keydown", shortcuts.handleKeyDown, true);
    return () => {
      el?.removeEventListener("keydown", shortcuts.handleKeyDown, true);
      shortcuts.dispose();
    };
  }, [openSheetId, containerRef, hasInteractedRef, seqRef, seqTimerRef, workbookRef]);
}

export function useSpreadsheetEditorNavigation({
  containerRef,
  createMutation,
  currentDataRef,
  hasInteractedRef,
  openSheetId,
  saveStatus,
  saveTimerRef,
  seqRef,
  seqTimerRef,
  setOpenSheetId,
  setSheetName,
  toast,
  updateMutation,
  workbookRef,
}: Pick<
  Awaited<ReturnType<typeof useSpreadsheetEditorData>>,
  | "containerRef"
  | "createMutation"
  | "currentDataRef"
  | "hasInteractedRef"
  | "openSheetId"
  | "saveStatus"
  | "saveTimerRef"
  | "seqRef"
  | "seqTimerRef"
  | "setOpenSheetId"
  | "setSheetName"
  | "toast"
  | "updateMutation"
  | "workbookRef"
>) {
  useSpreadsheetKeyboardShortcuts({ openSheetId, containerRef, hasInteractedRef, seqRef, seqTimerRef, workbookRef });

  const handleOpen = (id: number, name: string) => {
    setOpenSheetId(id);
    setSheetName(name);
  };

  const handleBack = () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      if (openSheetId !== null && currentDataRef.current.length > 0 && saveStatus !== "saved") {
        updateMutation.mutate({
          id: openSheetId,
          fields: { data: currentDataRef.current },
        });
      }
    }
    setOpenSheetId(null);
    currentDataRef.current = [];
  };

  const handleNew = () => {
    const data = defaultBlankSheets();
    createMutation.mutate({ name: "Untitled Spreadsheet", data });
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      createMutation.mutate(await uploadedWorkbook(file));
    } catch {
      toast({
        title: "Could not read file",
        description: "Make sure it is a valid .xlsx file.",
        variant: "destructive",
      });
    }
  };
  return { handleBack, handleNew, handleOpen, handleUpload };
}
