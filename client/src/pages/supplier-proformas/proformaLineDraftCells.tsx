import { Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProformasCatalog } from "@/i18n/catalog/supplier-proformas";
import type { useSupplierProformasState } from "./useSupplierProformasState";

type Draft = ReturnType<typeof useSupplierProformasState>["newLine"];

/** The line being typed: a new one, or the saved one being changed. */
export interface LineDraft {
  values: Draft;
  change: (part: Partial<Draft>) => void;
  isNew: boolean;
}

export function DraftText({
  draft,
  field,
  label,
  testId,
}: {
  draft: LineDraft;
  field: "barcode" | "itemName";
  label: string;
  testId: string;
}) {
  return (
    <Input
      aria-label={label}
      value={draft.values[field]}
      onChange={(event) => draft.change({ [field]: event.target.value })}
      placeholder={draft.isNew ? label : undefined}
      className="h-8 text-xs"
      data-testid={draft.isNew ? testId : undefined}
    />
  );
}

export function DraftNumber({
  draft,
  field,
  label,
  testId,
}: {
  draft: LineDraft;
  field: "qty" | "pricePerBale";
  label: string;
  testId: string;
}) {
  return (
    <NumericInput
      step={field === "pricePerBale" ? "0.01" : undefined}
      aria-label={label}
      value={draft.values[field]}
      onChange={(event) => draft.change({ [field]: event.target.value })}
      className={field === "pricePerBale" ? "h-8 text-xs w-20 text-end" : "h-8 text-xs w-16 text-end"}
      data-testid={draft.isNew ? testId : undefined}
    />
  );
}

/** Saves or drops the line being typed. */
export function DraftActions({
  onSave,
  onCancel,
  saving,
  isNew,
}: {
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  isNew: boolean;
}) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        aria-label={t("supplier-proformas.save")}
        size="icon"
        variant="ghost"
        onClick={onSave}
        disabled={saving}
        data-testid={isNew ? "button-save-new-line" : undefined}
      >
        <Save className="h-3 w-3" />
      </Button>
      <Button
        aria-label={t("supplier-proformas.cancel")}
        size="icon"
        variant="ghost"
        onClick={onCancel}
        data-testid={isNew ? "button-cancel-new-line" : undefined}
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}
