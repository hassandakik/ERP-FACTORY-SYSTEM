/**
 * LinkDialog — extracted sub-component.
 *
 * Extracted from FactoryStatusBuilder.tsx during the Phase 4 god-file split.
 */

import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { LinkDialogState, StatusBuilderSheet } from "../types";
import { fmt, resolveCellValue } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, factorySetupText } from "@/i18n/catalog/factory-setup";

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
  const fallback = res.broken
    ? factorySetupText("factory-setup.missingSource")
    : res.circular
      ? factorySetupText("factory-setup.circularReference")
      : "—";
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

const linkSchema = z.object({ sheetId: requiredChoice(), rowId: requiredChoice(), colId: requiredChoice() });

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
  const { t } = useModuleTranslation(factorySetupCatalog);
  const startValues = () => ({
    sheetId: state.sourceSheetId || sheets[0]?.stableId || "",
    rowId: state.sourceRowId || "",
    colId: state.sourceColId || "",
  });
  const form = useFormDialogForm(linkSchema, startValues());
  const { sheetId, rowId, colId } = form.watch();
  const srcSheet = sheets.find((s) => s.stableId === sheetId);
  const preview = linkPreview(sheets, sheetId, rowId, colId);

  return (
    <FormDialog
      open={state.open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      form={form}
      title={t("factory-setup.linkCell")}
      description={t("factory-setup.chooseTheSourcePage")}
      resetValues={startValues}
      onSubmit={(values) => onSave(values.sheetId, values.rowId, values.colId)}
      submit={{ label: t("factory-setup.saveLink"), testId: "sb-button-link-save" }}
      contentClassName="max-w-md"
      cancel={{ testId: "sb-button-link-cancel" }}
    >
      <FormSelectField
        control={form.control}
        name="sheetId"
        label={t("factory-setup.sourcePage")}
        required
        testId="sb-select-link-sheet"
        placeholder={t("factory-setup.selectPage")}
        options={sheets.map((s) => ({ value: s.stableId, label: s.name }))}
        onValueChange={() => {
          form.setValue("rowId", "", { shouldValidate: true });
          form.setValue("colId", "", { shouldValidate: true });
        }}
      />
      <FormSelectField
        control={form.control}
        name="rowId"
        label={t("factory-setup.sourceRow")}
        required
        testId="sb-select-link-row"
        placeholder={srcSheet ? t("factory-setup.selectRow") : t("factory-setup.selectPageFirst")}
        disabled={!srcSheet}
        options={[
          { value: "__diff__", label: t("factory-setup.differenceAutoCalculated") },
          ...(srcSheet?.rows.map((r) => ({ value: r.id, label: r.label || t("factory-setup.row3") })) ?? []),
        ]}
        onValueChange={() => form.setValue("colId", "", { shouldValidate: true })}
      />
      <FormSelectField
        control={form.control}
        name="colId"
        label={t("factory-setup.sourceColumn")}
        required
        testId="sb-select-link-col"
        placeholder={rowId ? t("factory-setup.selectColumn") : t("factory-setup.selectRowFirst")}
        disabled={!rowId}
        options={srcSheet?.columns.map((c) => ({ value: c.id, label: c.label || t("factory-setup.col") })) ?? []}
      />
      {colId && <LinkPreview label={preview.label} value={preview.value} />}
    </FormDialog>
  );
}
