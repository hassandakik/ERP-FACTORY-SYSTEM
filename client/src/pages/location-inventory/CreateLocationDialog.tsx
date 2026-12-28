import { z } from "zod";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState } from "react";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { saveErrorToast } from "@/lib/saveErrorToast";

export interface CreateLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (name: string) => Promise<unknown>;
  isPending: boolean;
}

/** Owns the Create Location dialog: its open flag and the create request. */
export function useCreateLocationDialog(onCreated?: () => void): {
  open: () => void;
  dialogProps: CreateLocationDialogProps;
} {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const mutation = useRecordChangeMutation({
    mutationFn: async (locationName: string) => {
      const res = await apiRequest("POST", API.locations.list.path, { name: locationName });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: t("location-inventory.locationCreated") });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      setOpen(false);
      onCreated?.();
    },
    onError: saveErrorToast(toast, { title: t("location-inventory.saveFailed") }),
  });
  return {
    open: () => setOpen(true),
    dialogProps: {
      open,
      onOpenChange: setOpen,
      onCreate: (locationName) => mutation.mutateAsync(locationName),
      isPending: mutation.isPending,
    },
  };
}

const createLocationSchema = z.object({ name: requiredText() });

export function CreateLocationDialog({ open, onOpenChange, onCreate, isPending }: CreateLocationDialogProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const form = useFormDialogForm(createLocationSchema, { name: "" });
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={t("location-inventory.createLocation")}
      resetValues={{ name: "" }}
      onSubmit={(values) => onCreate(values.name)}
      pending={isPending}
      submitLabel={t("location-inventory.create")}
      otherErrors="caller"
      contentClassName="sm:max-w-sm"
      submitTestId="button-confirm-create-location"
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("location-inventory.locationName")}
        required
        testId="input-create-location-name"
        inputProps={{ placeholder: t("location-inventory.eGWarehouseA") }}
      />
    </FormDialog>
  );
}
