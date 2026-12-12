/**
 * LinkDialog — extracted sub-component.
 *
 * Extracted from FactoryStatusBuilder.tsx during the Phase 4 god-file split.
 */
import { useState, useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import type { LinkDialogState, StatusBuilderSheet } from "../types";
import { fmt, resolveCellValue } from "../utils";

type Resolved = ReturnType<typeof resolveCellValue>;

function previewValue(res: Resolved): string {
  if (res.broken) return "#REF!";
  if (res.circular) return "#CYCLE!";
  return res.value !== null ? fmt(res.value) : "—";
}

/** "Page → Row → Column" of the chosen source, or "" when it cannot be found. */
function pathLabel(sheet: StatusBuilderSheet | undefined, rowId: string, colId: string): string {
  const sCol = sheet?.columns.find((c) => c.id === colId);
  if (rowId === "__diff__") return `${sheet?.name} → Difference (auto) → ${sCol?.label || "(col)"}`;
  const sRow = sheet?.rows.find((r) => r.id === rowId);
  return sRow && sCol ? `${sheet?.name} → ${sRow.label || "(row)"} → ${sCol.label || "(col)"}` : "";
}

function linkPreview(sheets: StatusBuilderSheet[], sheetId: string, rowId: string, colId: string) {
  if (!sheetId || !rowId || !colId) return { label: "—", value: "—" };
  const res = resolveCellValue(sheets, sheetId, rowId, colId);
  const fallback = res.broken ? "Missing source" : res.circular ? "Circular reference" : "—";
  const sheet = sheets.find((s) => s.stableId === sheetId);
  return { label: pathLabel(sheet, rowId, colId) || fallback, value: previewValue(res) };
}

function LinkPreview({ label, value }: { label: string; value: string }) {
  const error = value === "#REF!" || value === "#CYCLE!";
  return (
    <div className="rounded-md border bg-muted/40 px-3 py-2">
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <p className={`text-sm font-mono font-medium ${error ? "text-destructive-soft-foreground" : ""}`}>{value}</p>
    </div>
  );
}

/** One labelled source select; the label also names the select for screen readers. */
function SourceField({
  label,
  testId,
  placeholder,
  value,
  onValueChange,
  disabled,
  children,
}: {
  label: string;
  testId: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">{label}</label>
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger aria-label={label} data-testid={testId}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  );
}

export function LinkDialog({
  state,
  sheets,
  onClose,
  onSave,
}: {
  state: LinkDialogState;
  sheets: StatusBuilderSheet[];
  onClose: () => void;
  onSave: (sourceSheetId: string, sourceRowId: string, sourceColId: string) => void;
}) {
  const [selSheetId, setSelSheetId] = useState("");
  const [selRowId, setSelRowId] = useState("");
  const [selColId, setSelColId] = useState("");

  useEffect(() => {
    if (state.open) {
      setSelSheetId(state.sourceSheetId || sheets[0]?.stableId || "");
      setSelRowId(state.sourceRowId || "");
      setSelColId(state.sourceColId || "");
    }
  }, [sheets, state.open, state.sourceColId, state.sourceRowId, state.sourceSheetId]);

  const srcSheet = sheets.find((s) => s.stableId === selSheetId);
  const preview = linkPreview(sheets, selSheetId, selRowId, selColId);
  const canSave = !!selSheetId && !!selRowId && !!selColId;
  const pickSheet = (v: string) => {
    setSelSheetId(v);
    setSelRowId("");
    setSelColId("");
  };
  const pickRow = (v: string) => {
    setSelRowId(v);
    setSelColId("");
  };

  return (
    <Dialog
      open={state.open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Link Cell</DialogTitle>
          <DialogDescription>Choose the source page, row, and column to pull data from.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <SourceField
            label="Source Page"
            testId="sb-select-link-sheet"
            placeholder="Select page…"
            value={selSheetId}
            onValueChange={pickSheet}
          >
            {sheets.map((s) => (
              <SelectItem key={s.stableId} value={s.stableId}>
                {s.name}
              </SelectItem>
            ))}
          </SourceField>
          <SourceField
            label="Source Row"
            testId="sb-select-link-row"
            placeholder={srcSheet ? "Select row…" : "Select page first"}
            value={selRowId}
            onValueChange={pickRow}
            disabled={!srcSheet}
          >
            <SelectItem value="__diff__">Difference (auto-calculated)</SelectItem>
            {srcSheet?.rows.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.label || "(row)"}
              </SelectItem>
            ))}
          </SourceField>
          <SourceField
            label="Source Column"
            testId="sb-select-link-col"
            placeholder={selRowId ? "Select column…" : "Select row first"}
            value={selColId}
            onValueChange={setSelColId}
            disabled={!selRowId}
          >
            {srcSheet?.columns.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.label || "(col)"}
              </SelectItem>
            ))}
          </SourceField>
          {selColId && <LinkPreview label={preview.label} value={preview.value} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} data-testid="sb-button-link-cancel">
            Cancel
          </Button>
          <Button
            onClick={() => onSave(selSheetId, selRowId, selColId)}
            disabled={!canSave}
            data-testid="sb-button-link-save"
          >
            Save Link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
