// Extracted from ./SpreadsheetEditor.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Sheet as FortuneSheet } from "@fortune-sheet/core";
import type { WorkbookInstance } from "@fortune-sheet/react";
import type { SpreadsheetListItem } from "./spreadsheetEditorModel";
import { isExcelMode, type SpreadsheetData } from "@/lib/excelSync";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { spreadsheetEditorText as t, spreadsheetEditorText } from "@/i18n/catalog/spreadsheet-editor";

type UpdateFields = { id: number; fields: { name?: string; data?: unknown } };

const sheetKey = (id: number | null) => ["/api/spreadsheets", id];

function clearSaveTimer(timer: MutableRefObject<ReturnType<typeof setTimeout> | null>) {
  if (timer.current) clearTimeout(timer.current);
  timer.current = null;
}

/** Saves the open workbook 1.5 s after the last edit, or at once when it is left. */
function useSpreadsheetAutosave({
  openSheetId,
  updateMutation: { mutate },
  setSaveStatus,
  saveTimerRef,
  currentDataRef,
  hasInteractedRef,
  rawXlsxRef,
}: {
  openSheetId: number | null;
  updateMutation: { mutate: (variables: UpdateFields) => void };
  setSaveStatus: (status: "saved" | "saving" | "unsaved") => void;
  saveTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  currentDataRef: MutableRefObject<FortuneSheet[]>;
  hasInteractedRef: MutableRefObject<boolean>;
  rawXlsxRef: MutableRefObject<string>;
}) {
  const save = useCallback(
    (sheets: FortuneSheet[]) => {
      clearSaveTimer(saveTimerRef);
      if (openSheetId === null) return;
      setSaveStatus("saving");
      const data: SpreadsheetData = rawXlsxRef.current
        ? { mode: "excel", rawXlsx: rawXlsxRef.current, sheets }
        : sheets;
      // Opening the sheet again reads this copy, so it must hold the latest edits.
      queryClient.setQueryData(sheetKey(openSheetId), (opened: object | undefined) =>
        opened ? { ...opened, data } : opened
      );
      mutate({ id: openSheetId, fields: { data } });
    },
    [openSheetId, mutate, setSaveStatus, saveTimerRef, rawXlsxRef]
  );

  // The workbook reports its sheets again whenever this callback changes, so it must stay the same between renders.
  const handleChange = useCallback(
    (data: FortuneSheet[]) => {
      // Only save data that results from a real user interaction.
      // Fortune Sheet fires onChange multiple times during initialization
      // (at ~50ms AND again at ~200-500ms for formula/dependency computation).
      // Blocking all saves until the user physically clicks or types ensures
      // we never overwrite correct uploaded data with Fortune Sheet's init state.
      if (!hasInteractedRef.current) return;
      currentDataRef.current = data;
      setSaveStatus("unsaved");
      clearSaveTimer(saveTimerRef);
      saveTimerRef.current = setTimeout(() => save(data), 1500);
    },
    [save, setSaveStatus, saveTimerRef, currentDataRef, hasInteractedRef]
  );

  const saveUnsavedChanges = () => {
    if (currentDataRef.current.length > 0) save(currentDataRef.current);
  };
  return { handleChange, saveUnsavedChanges };
}

export function useSpreadsheetEditorData() {
  const { toast } = useToast();
  const [openSheetId, setOpenSheetId] = useState<number | null>(null);
  const [sheetName, setSheetName] = useState("Untitled Spreadsheet");
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName] = useState("");
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "unsaved">("saved");
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentDataRef = useRef<FortuneSheet[]>([]);
  const hasInteractedRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<WorkbookInstance | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Caches the base64 rawXlsx for Excel-mode sheets so autosave and download can use it
  const rawXlsxRef = useRef<string>("");
  // Keyboard shortcut sequence state: tracks partial multi-key sequences
  const seqRef = useRef<string>("");
  const seqTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    data: library = [],
    isLoading: libraryLoading,
    isError: libraryError,
    refetch: refetchLibrary,
  } = useQuery<SpreadsheetListItem[]>({
    queryKey: ["/api/spreadsheets"],
  });
  const {
    data: openedSheet,
    isLoading: sheetLoading,
    isError: sheetError,
    refetch: refetchSheet,
  } = useQuery({
    queryKey: sheetKey(openSheetId),
    queryFn: async () => {
      const res = await fetch(`/api/spreadsheets/${openSheetId}`, { credentials: "include" });
      if (!res.ok) throw new Error(spreadsheetEditorText("spreadsheet-editor.failedToLoadSpreadsheet"));
      return res.json();
    },
    enabled: openSheetId !== null,
  });

  const createMutation = useMutation({
    mutationFn: async (payload: { name: string; data: unknown }) => {
      const res = await apiRequest("POST", "/api/spreadsheets", payload);
      return res.json();
    },
    onSuccess: (sheet) => {
      queryClient.setQueryData(["/api/spreadsheets", sheet.id], sheet);
      void queryClient.invalidateQueries({ queryKey: ["/api/spreadsheets"], exact: true });
      setOpenSheetId(sheet.id);
      setSheetName(sheet.name);
      setSaveStatus("saved");
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: t("spreadsheet-editor.errorCreating"), variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, fields }: UpdateFields) => {
      const res = await apiRequest("PATCH", `/api/spreadsheets/${id}`, fields);
      return res.json();
    },
    onSuccess: () => {
      // An edit made while this save was running is still waiting for its own.
      if (saveTimerRef.current === null) setSaveStatus("saved");
      void queryClient.invalidateQueries({ queryKey: ["/api/spreadsheets"], exact: true });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      setSaveStatus("unsaved");
      // The status line is hidden on phones and gone once the sheet is left.
      toast({ title: t("spreadsheet-editor.couldNotSave"), variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/spreadsheets/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/spreadsheets"] });
      if (openSheetId === deleteTarget) setOpenSheetId(null);
      setDeleteTarget(null);
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: t("spreadsheet-editor.errorDeleting"), variant: "destructive" });
    },
  });

  const { handleChange, saveUnsavedChanges } = useSpreadsheetAutosave({
    openSheetId,
    updateMutation,
    setSaveStatus,
    saveTimerRef,
    currentDataRef,
    hasInteractedRef,
    rawXlsxRef,
  });

  const markInteracted = useCallback(() => {
    hasInteractedRef.current = true;
  }, []);

  useEffect(() => {
    currentDataRef.current = [];
    hasInteractedRef.current = false;
    setSaveStatus("saved");
    clearSaveTimer(saveTimerRef);
  }, [openSheetId]);

  // Cache rawXlsx whenever the opened sheet changes (Excel mode vs native mode)
  useEffect(() => {
    if (openedSheet && isExcelMode(openedSheet.data)) {
      rawXlsxRef.current = openedSheet.data.rawXlsx;
    } else {
      rawXlsxRef.current = "";
    }
  }, [openedSheet]);
  return {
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
  };
}
