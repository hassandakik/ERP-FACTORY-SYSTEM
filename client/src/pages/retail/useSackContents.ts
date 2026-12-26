import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useSackReviewGuard } from "./useSackReviewGuard";
import { uploadRetailPhoto } from "./retailPhotoUpload";
import { parseRetailSupplierSpreadsheetFile } from "./retailSupplierImportSpreadsheet";
import type { RetailSupplierImportRow } from "./retailSupplierImportDraft";
import {
  empty,
  validItem,
  manualLine,
  savedContents,
  type Form,
  type ContentsProps,
  type Change,
} from "./retailSackContentsForm";
import { retailText } from "@/i18n/catalog/retail";
function useContentsForm() {
  const [form, setForm] = useState<Form>(empty);
  const [edit, setEdit] = useState<number | null>(null);
  const [editVersion, setEditVersion] = useState<number | null>(null);
  const [file, setFile] = useState<{ name: string; digest: string; rows: RetailSupplierImportRow[] } | null>(null);
  const [reading, setReading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  return {
    form,
    setForm,
    edit,
    setEdit,
    editVersion,
    setEditVersion,
    file,
    setFile,
    reading,
    setReading,
    uploading,
    setUploading,
    error,
    setError,
    notice,
    setNotice,
    page,
    setPage,
    search,
    setSearch,
  };
}
type ContentsForm = ReturnType<typeof useContentsForm>;
function useContentsChange(props: ContentsProps, state: ContentsForm, active: boolean) {
  const { companyId, record, onBusyChange } = props;
  const { editVersion, setError, setNotice, setFile, setForm, setEdit, setEditVersion } = state;
  const retry = useRef<{ key: string; payload: Change & { expectedVersion: number; requestId: string } } | null>(null);
  return useMutation({
    mutationFn: async (change: Change) => {
      if (!active) throw new Error(retailText("retail.companyChangedReopenSack"));
      const expectedVersion = change.kind === "edit" ? editVersion : record.version;
      if (expectedVersion === null) throw new Error(retailText("retail.reopenTheItemBefore"));
      const key = JSON.stringify({ expectedVersion, change });
      let attempt = retry.current;
      if (attempt?.key !== key) {
        attempt = { key, payload: { ...change, expectedVersion, requestId: crypto.randomUUID() } };
        retry.current = attempt;
      }
      const payload = attempt.payload;
      return (await apiRequest("POST", `/api/retail/sack-intake/${record.operationId}/contents`, payload)).json();
    },
    onMutate: () => {
      onBusyChange(true);
      setError("");
      setNotice("");
    },
    onSuccess: async (_result, change) => {
      retry.current = null;
      if (change.kind === "append" && change.source === "excel") setFile(null);
      else if (change.kind !== "remove") {
        setForm(empty());
        setEdit(null);
        setEditVersion(null);
      }
      setNotice(retailText("retail.sackContentsSaved"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["retail-sack-intake-detail", companyId, record.operationId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] }),
      ]);
    },
    onError: (e) => setError(e.message),
    onSettled: () => onBusyChange(false),
  });
}
export function useSackContents(props: ContentsProps) {
  const { companyId, record, disabled, onBusyChange } = props;
  const state = useContentsForm();
  const { form, edit, editVersion, reading, uploading, search, page, file, setError } = state;
  const { selectedCompany } = useCompany();
  const active = selectedCompany?.id === companyId;
  const update = useContentsChange(props, state, active);
  const editLocked = disabled || !active || reading || uploading || update.isPending;
  const busy = editLocked || Boolean(props.refreshing);
  const reviewIsCurrent = useSackReviewGuard(companyId, !busy, record);
  const valid = validItem(form);
  function saveItem() {
    if (!valid || busy) return;
    if (edit !== null && editVersion !== record.version) {
      setError(retailText("retail.sackChangedWhileEditing"));
      return;
    }
    const line = manualLine(form);
    update.mutate(
      edit === null ? { kind: "append", source: "manual", lines: [line] } : { kind: "edit", rowNumber: edit, line }
    );
  }
  const invalid = file?.rows.filter((r) => r.errors.length) ?? [];
  return {
    ...state,
    ...savedContents(record, search, page),
    record,
    editLocked,
    busy,
    valid,
    reviewIsCurrent,
    saveItem,
    update,
    invalid,
    readFile: (input: File) => readFile(input, state, onBusyChange),
    addPhoto: (input: File) => addPhoto(input, state, onBusyChange, editLocked),
  };
}
export type SackContentsView = ReturnType<typeof useSackContents>;
async function readFile(input: File, state: ContentsForm, onBusyChange: (busy: boolean) => void) {
  const { setReading, setFile, setError, setNotice } = state;

  setReading(true);
  onBusyChange(true);
  setError("");
  setNotice("");
  setFile(null);
  try {
    const bytes = await input.arrayBuffer();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const parsed = await parseRetailSupplierSpreadsheetFile(input, { costMode: "sack" });
    setFile({ name: input.name, digest, rows: parsed });
  } catch (e) {
    setError(e instanceof Error ? e.message : String(e));
  } finally {
    setReading(false);
    onBusyChange(false);
  }
}
async function addPhoto(input: File, state: ContentsForm, onBusyChange: (busy: boolean) => void, busy: boolean) {
  const { form, setForm, setError, setUploading } = state;

  if (form.imageUrls.length >= 4 || busy) return;
  setUploading(true);
  onBusyChange(true);
  setError("");
  try {
    const url = await uploadRetailPhoto(input);
    setForm((previous) => ({ ...previous, imageUrls: [...previous.imageUrls, url].slice(0, 4) }));
  } catch (e) {
    setError(e instanceof Error ? e.message : String(e));
  } finally {
    setUploading(false);
    onBusyChange(false);
  }
}
