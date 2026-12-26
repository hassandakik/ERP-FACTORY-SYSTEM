/**
 * ItemFormDialog — extracted from FactorySheetsAndSacks.tsx during the Phase 4
 * god-file split, built on FormDialog.
 */
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormGrid } from "@/components/ui/form";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ViewUsdText } from "@/components/ViewUsd";

import type { SheetsAndSacksItem } from "../types";
import { TYPE_LABELS, TYPES } from "../utils";
import { ColorPicker } from "./ColorPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

const itemSchema = z.object({
  type: z.string(),
  name: z
    .string()
    .trim()
    .min(1, { error: () => factoryStockText("factory-stock.nameIsRequired") }),
  size: optionalText(),
  packQty: numberText({ optional: true, nonNegative: true, integer: true }),
  pcsPerPack: numberText({ optional: true, nonNegative: true, integer: true }),
  unitPrice: numberText({ optional: true, nonNegative: true }),
  rowColor: z.string(),
  notes: optionalText(),
});
type ItemValues = z.infer<typeof itemSchema>;

function valuesOf(existing?: SheetsAndSacksItem | null): ItemValues {
  return {
    type: existing?.type ?? "Sheet",
    name: existing?.name ?? "",
    size: existing?.size ?? "",
    packQty: existing?.packQty != null ? String(existing.packQty) : "",
    pcsPerPack: existing?.pcsPerPack != null ? String(existing.pcsPerPack) : "",
    unitPrice: existing?.unitPrice != null ? String(existing.unitPrice) : "",
    rowColor: existing?.rowColor ?? "",
    notes: existing?.notes ?? "",
  };
}

export function ItemFormDialog({
  open,
  onClose,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  existing?: SheetsAndSacksItem | null;
}) {
  const { t: mt } = useModuleTranslation(factoryStockCatalog);
  const { toast } = useToast();
  const form = useFormDialogForm(itemSchema, valuesOf(existing));
  const [packQty, pcsPerPack, unitPrice, rowColor] = form.watch(["packQty", "pcsPerPack", "unitPrice", "rowColor"]);
  const totalPcs = (parseInt(packQty) || 0) * (parseInt(pcsPerPack) || 0);
  const totalValue = totalPcs * (parseFloat(unitPrice) || 0);

  const recordChanges = useExistingRecordChangeAccess();
  const saveMutation = useMutation({
    mutationFn: createSaveRequest({ recordChanges, existing }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks"] });
      toast({ title: existing ? mt("factory-stock.itemUpdated") : mt("factory-stock.itemAdded") });
      onClose();
    },
    onError: saveErrorToast(toast, { title: mt("factory-stock.saveFailed") }),
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      form={form}
      title={existing ? mt("factory-stock.editItem") : mt("factory-stock.addItem")}
      resetValues={() => valuesOf(existing)}
      onSubmit={(values) =>
        saveMutation.mutateAsync({
          type: values.type,
          name: values.name,
          size: values.size || null,
          quantity: totalPcs,
          packQty: values.packQty !== "" ? parseInt(values.packQty) : null,
          pcsPerPack: values.pcsPerPack !== "" ? parseInt(values.pcsPerPack) : null,
          unitPrice: parseFloat(values.unitPrice) || 0,
          rowColor: values.rowColor || null,
          notes: values.notes || null,
        })
      }
      pending={saveMutation.isPending}
      submitLabel={existing ? mt("factory-stock.update") : mt("factory-stock.addItem")}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <FormSelectField
        control={form.control}
        name="type"
        label={mt("factory-stock.type")}
        options={TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
      />
      <FormTextField
        control={form.control}
        name="name"
        label={mt("factory-stock.name")}
        required
        inputProps={{ placeholder: mt("factory-stock.eGPurpleSheet") }}
      />
      <FormTextField
        control={form.control}
        name="size"
        label={mt("factory-stock.sizeWeight")}
        inputProps={{ placeholder: mt("factory-stock.eG50kg100") }}
      />
      <FormGrid minColumnWidth="9rem" className="gap-3">
        <FormNumberField
          control={form.control}
          name="packQty"
          label={mt("factory-stock.qtyPacks")}
          inputProps={{ step: "1", min: "0", placeholder: "0" }}
        />
        <FormNumberField
          control={form.control}
          name="pcsPerPack"
          label={mt("factory-stock.packPcs")}
          inputProps={{ step: "1", min: "0", placeholder: "0" }}
        />
      </FormGrid>
      <div className="rounded-md bg-muted/50 px-3 py-2 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{mt("factory-stock.totalPcs2")}</span>
        <span className="font-mono font-semibold">{totalPcs.toLocaleString("en-US")}</span>
      </div>
      <FormNumberField
        control={form.control}
        name="unitPrice"
        label={mt("factory-stock.pricePerPiece")}
        inputProps={{ step: "0.001", min: "0", placeholder: "0.000" }}
      />
      <div className="rounded-md bg-muted/50 px-3 py-2 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{mt("factory-stock.totalValue2")}</span>
        <ViewUsdText className="font-mono font-semibold" value={totalValue} />
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{mt("factory-stock.rowColor")}</p>
        <ColorPicker value={rowColor} onChange={(color) => form.setValue("rowColor", color, { shouldDirty: true })} />
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label={mt("factory-stock.notes")}
        textareaProps={{ placeholder: mt("factory-stock.optionalNotes"), className: "resize-none", rows: 2 }}
      />
    </FormDialog>
  );
}

function createSaveRequest({
  recordChanges,
  existing,
}: {
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  existing: SheetsAndSacksItem | null | undefined;
}) {
  return async (data: {
    type: string;
    name: string;
    size: string | null;
    quantity: number;
    packQty: number | null;
    pcsPerPack: number | null;
    unitPrice: number;
    rowColor: string | null;
    notes: string | null;
  }) => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    if (existing) return apiRequest("PATCH", `/api/factory/sheets-sacks/${existing.id}`, data);
    return apiRequest("POST", "/api/factory/sheets-sacks", data);
  };
}
