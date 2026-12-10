import type { ClientErrorLike } from "@/lib/clientError";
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
import { numberText, optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormGrid } from "@/components/ui/form";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatUsd } from "@/lib/moneyDisplay";

import type { SheetsAndSacksItem } from "../types";
import { TYPES } from "../utils";
import { ColorPicker } from "./ColorPicker";

const usd = (value: string | number) => formatUsd(parseFloat(String(value) || "0"), 2);

const itemSchema = z.object({
  type: z.string(),
  name: requiredText("Name is required"),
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
  const { toast } = useToast();
  const form = useFormDialogForm(itemSchema, valuesOf(existing));
  const [packQty, pcsPerPack, unitPrice, rowColor] = form.watch(["packQty", "pcsPerPack", "unitPrice", "rowColor"]);
  const totalPcs = (parseInt(packQty) || 0) * (parseInt(pcsPerPack) || 0);
  const totalValue = totalPcs * (parseFloat(unitPrice) || 0);

  const recordChanges = useExistingRecordChangeAccess();
  const saveMutation = useMutation({
    mutationFn: async (data: {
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
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks"] });
      toast({ title: existing ? "Item updated" : "Item added" });
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      form={form}
      title={existing ? "Edit Item" : "Add Item"}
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
      submitLabel={existing ? "Update" : "Add Item"}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <FormSelectField
        control={form.control}
        name="type"
        label="Type"
        options={TYPES.map((t) => ({ value: t, label: t }))}
      />
      <FormTextField
        control={form.control}
        name="name"
        label="Name"
        required
        inputProps={{ placeholder: "e.g. Purple Sheet 50kg" }}
      />
      <FormTextField
        control={form.control}
        name="size"
        label="Size / Weight"
        inputProps={{ placeholder: "e.g. 50kg, 100×80cm" }}
      />
      <FormGrid minColumnWidth="9rem" className="gap-3">
        <FormNumberField
          control={form.control}
          name="packQty"
          label="Qty (packs)"
          inputProps={{ step: "1", min: "0", placeholder: "0" }}
        />
        <FormNumberField
          control={form.control}
          name="pcsPerPack"
          label="# / Pack (pcs)"
          inputProps={{ step: "1", min: "0", placeholder: "0" }}
        />
      </FormGrid>
      <div className="rounded-md bg-muted/50 px-3 py-2 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Total pcs</span>
        <span className="font-mono font-semibold">{totalPcs.toLocaleString("en-US")}</span>
      </div>
      <FormNumberField
        control={form.control}
        name="unitPrice"
        label="Price per piece ($)"
        inputProps={{ step: "0.001", min: "0", placeholder: "0.000" }}
      />
      <div className="rounded-md bg-muted/50 px-3 py-2 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Total value</span>
        <span className="font-mono font-semibold">{usd(totalValue)}</span>
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Row Color</p>
        <ColorPicker value={rowColor} onChange={(color) => form.setValue("rowColor", color, { shouldDirty: true })} />
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label="Notes"
        textareaProps={{ placeholder: "Optional notes...", className: "resize-none", rows: 2 }}
      />
    </FormDialog>
  );
}
