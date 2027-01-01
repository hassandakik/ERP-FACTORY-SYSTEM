import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { AlertTriangle } from "lucide-react";
import type { RawStockRow } from "./RawStockTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export interface DeductStockPayload {
  supplierId: number | null;
  kg: string;
  notes: string;
  reference: string;
  costPerKg?: string;
  currencyCode: string;
}

const deductStockSchema = z.object({ kg: numberText({ positive: true }), notes: z.string(), reference: z.string() });
const EMPTY_DEDUCTION = { kg: "", notes: "", reference: "" };

interface MutationLike<TVars> {
  isPending: boolean;
  mutate: (vars: TVars) => void;
}

interface DeductStockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deductingRow: RawStockRow | null;
  deductReceivedMutation: MutationLike<DeductStockPayload>;
  wrapAdminAction: (action: () => void, title: string) => void;
}

export function DeductStockDialog({
  open,
  onOpenChange,
  deductingRow,
  deductReceivedMutation,
  wrapAdminAction,
}: DeductStockDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const form = useFormDialogForm(deductStockSchema, EMPTY_DEDUCTION);

  const deduct = (values: z.infer<typeof deductStockSchema>) =>
    deductReceivedMutation.mutate({
      supplierId: deductingRow?.supplierId ?? null,
      kg: values.kg,
      notes: values.notes,
      reference: values.reference,
      costPerKg: deductingRow?.costPerKgUsd || deductingRow?.costPerKg || undefined,
      currencyCode: "USD",
    });

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-destructive" />
          {t("factory-raw.deductReceivedStock")}
        </span>
      }
      description={t("factory-raw.permanentlyRemoveWeightFrom")}
      resetValues={EMPTY_DEDUCTION}
      onSubmit={(values) => wrapAdminAction(() => deduct(values), t("factory-raw.deductStock"))}
      pending={deductReceivedMutation.isPending}
      submit={{
        label: t("factory-raw.confirmDeduction"),
        pendingLabel: t("factory-raw.deducting"),
        variant: "destructive",
      }}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <div className="rounded-md bg-muted/50 p-3 text-sm">
        <p className="font-medium">{deductingRow?.supplierName}</p>
        <p className="text-muted-foreground mt-1">
          {tNode("factory-raw.availableToDeductKg", { freeKg: deductingRow?.freeKg || deductingRow?.receivedKg })}
        </p>
      </div>
      <FormNumberField
        control={form.control}
        name="kg"
        label={t("factory-raw.quantityToDeductKg")}
        required
        inputProps={{ step: "0.001", placeholder: "0.000" }}
      />
      <FormTextField
        control={form.control}
        name="reference"
        label={t("factory-raw.referenceOptional")}
        inputProps={{ placeholder: t("factory-raw.eGWasteLog") }}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-raw.notesOptional")}
        textareaProps={{ placeholder: t("factory-raw.reasonForDeduction") }}
      />
    </FormDialog>
  );
}
