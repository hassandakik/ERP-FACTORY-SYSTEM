import { z } from "zod";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FORM_MESSAGES, numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { LOCATION_INVENTORY_PATHS as PATHS } from "@/lib/api/locationInventoryReads";
import type { InventoryLocation, RenameLocationVariables } from "./locationInventoryTypes";
import type { OpenLocationDialog } from "./locationInventoryFeatureTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { saveErrorToast } from "@/lib/saveErrorToast";

const renameLocationSchema = z.object({
  // Kept as typed: the server decides about surrounding spaces.
  name: z.string().refine((value) => value.trim() !== "", FORM_MESSAGES.required),
  deduction: numberText({ optional: true }),
});

type RenameLocationValues = z.infer<typeof renameLocationSchema>;

export interface RenameLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the fields start with each time the dialog opens. */
  values: RenameLocationValues;
  onSave: (values: RenameLocationValues) => Promise<unknown>;
  isPending: boolean;
}

/** Owns the Rename Location dialog: the location being edited, its starting values and the PATCH request. */
export function useRenameLocationDialog(onLocationUpdated: (updated: InventoryLocation) => void): {
  open: OpenLocationDialog;
  dialogProps: RenameLocationDialogProps;
} {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState<InventoryLocation | null>(null);
  const [values, setValues] = useState<RenameLocationValues>({ name: "", deduction: "" });

  const mutation = useMutation({
    mutationFn: async ({ id, name: newName, supplierPartnerPayableDeductionPerQty }: RenameLocationVariables) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const payload: Record<string, unknown> = { name: newName };
      if (supplierPartnerPayableDeductionPerQty !== undefined)
        payload.supplierPartnerPayableDeductionPerQty = supplierPartnerPayableDeductionPerQty;
      const res = await apiRequest("PATCH", PATHS.location(id), payload);
      return res.json();
    },
    onSuccess: (updated) => {
      toast({
        title: t("location-inventory.locationRenamed"),
        description: t("location-inventory.renamedTo", { name: updated.name }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      onLocationUpdated(updated);
      setOpen(false);
    },
    onError: saveErrorToast(toast, { title: t("location-inventory.updateFailed") }),
  });

  const openFor: OpenLocationDialog = (loc, e) => {
    e?.stopPropagation();
    setLocation(loc);
    setValues({
      name: loc.name,
      deduction: parseFloat(String(loc.supplierPartnerPayableDeductionPerQty ?? "0")).toString(),
    });
    setOpen(true);
  };

  return {
    open: openFor,
    dialogProps: {
      open,
      onOpenChange: setOpen,
      values,
      onSave: async ({ name, deduction }) => {
        if (!location) return;
        await mutation.mutateAsync({
          id: location.id,
          name,
          supplierPartnerPayableDeductionPerQty: parseFloat(deduction),
        });
      },
      isPending: mutation.isPending,
    },
  };
}

export function RenameLocationDialog({ open, onOpenChange, values, onSave, isPending }: RenameLocationDialogProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const form = useFormDialogForm(renameLocationSchema, values);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={t("location-inventory.renameLocation2")}
      description={t("location-inventory.updateTheNameAnd")}
      resetValues={values}
      onSubmit={onSave}
      pending={isPending}
      submitLabel={t("location-inventory.save")}
      otherErrors="caller"
      contentClassName="sm:max-w-[425px]"
      submitTestId="button-confirm-rename"
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("location-inventory.locationName")}
        required
        testId="input-rename-location"
        inputProps={{ placeholder: t("location-inventory.enterNewName") }}
      />
      <FormNumberField
        control={form.control}
        name="deduction"
        label={t("location-inventory.supplierPartnerDeductionPer")}
        description={t("location-inventory.amountAutomaticallyDeductedFro")}
        testId="input-rename-deduction"
        inputProps={{ step: "0.01", placeholder: "0.00" }}
      />
    </FormDialog>
  );
}
