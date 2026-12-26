import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Plus } from "lucide-react";
import type { RawStockRow } from "./RawStockTable";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";
const adjustmentSchema = z.object({
  type: z.enum(["ADD", "REMOVE"]),
  date: requiredText(),
  kg: numberText({ positive: true }),
  costPerKg: numberText({ optional: true }),
  reference: z.string(),
  notes: z.string(),
});
type AdjustmentValues = z.infer<typeof adjustmentSchema>;

const startValues = (): AdjustmentValues => ({
  type: "ADD",
  date: toIsoLocalDate(new Date()),
  kg: "",
  costPerKg: "",
  reference: "",
  notes: "",
});

const ADJUSTMENT_TYPES = [
  {
    value: "ADD",
    get label() {
      return factoryRawText("factory-raw.addStock");
    },
  },
  {
    value: "REMOVE",
    get label() {
      return factoryRawText("factory-raw.removeStock");
    },
  },
];

export interface StockAdjustmentPayload {
  type: string;
  kg: string;
  costPerKg: string;
  currencyCode: string;
  supplierId: number | null;
  materialLabel: string | null | undefined;
  notes: string;
  reference: string;
  date: string;
}

interface MutationLike<TVars> {
  isPending: boolean;
  mutate: (vars: TVars) => void;
}

interface StockAdjustmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adjustingRow: RawStockRow | null;
  createAdjustmentMutation: MutationLike<StockAdjustmentPayload>;
  wrapAdminAction: (action: () => void, title: string) => void;
}

export function StockAdjustmentDialog({
  open,
  onOpenChange,
  adjustingRow,
  createAdjustmentMutation,
  wrapAdminAction,
}: StockAdjustmentDialogProps) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const form = useFormDialogForm(adjustmentSchema, startValues());

  // The "Update Cost per KG" type is retired (accounting audit phase 19 C):
  // supplier costs change through the reviewed bale re-cost only.
  const adjust = (values: AdjustmentValues) =>
    createAdjustmentMutation.mutate({
      type: values.type,
      kg: values.kg,
      costPerKg: values.costPerKg || "0",
      currencyCode: "USD",
      supplierId: adjustingRow?.supplierId ?? null,
      materialLabel: adjustingRow?.supplierName,
      notes: values.notes,
      reference: values.reference,
      date: values.date,
    });

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Plus className="h-5 w-5" />
          {t("factory-raw.adjustStock", { supplierName: String(adjustingRow?.supplierName) })}
        </span>
      }
      description={t("factory-raw.manuallyAddOrRemove")}
      resetValues={startValues}
      onSubmit={(values) => wrapAdminAction(() => adjust(values), t("factory-raw.adjustStock2"))}
      pending={createAdjustmentMutation.isPending}
      submitLabel={t("factory-raw.saveAdjustment")}
      pendingLabel={t("factory-raw.saving")}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <FormSelectField
        control={form.control}
        name="type"
        label={t("factory-raw.adjustmentType")}
        required
        options={ADJUSTMENT_TYPES}
      />
      <FormTextField
        control={form.control}
        name="date"
        label={t("factory-raw.date")}
        required
        inputProps={{ type: "date" }}
      />
      <FormNumberField
        control={form.control}
        name="kg"
        label={t("factory-raw.quantityKg")}
        required
        inputProps={{ step: "0.001", placeholder: "0.000" }}
      />
      <FormNumberField
        control={form.control}
        name="costPerKg"
        label={t("factory-raw.costPerKg")}
        inputProps={{ step: "0.0001", placeholder: "0.0000" }}
      />
      <FormTextField
        control={form.control}
        name="reference"
        label={t("factory-raw.referenceOptional")}
        inputProps={{ placeholder: t("factory-raw.eGInv123") }}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-raw.notesOptional")}
        textareaProps={{ placeholder: t("factory-raw.adjustmentReason") }}
      />
    </FormDialog>
  );
}
