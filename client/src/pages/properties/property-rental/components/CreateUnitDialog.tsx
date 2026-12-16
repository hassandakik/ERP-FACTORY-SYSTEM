import type { ClientErrorLike } from "@/lib/clientError";
/**
 * CreateUnitDialog — extracted sub-component, built on FormDialog.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import { queryClient, apiRequest } from "@/lib/queryClient";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useToast } from "@/hooks/use-toast";
import { useApiBase } from "../shared";

const unitSchema = z.object({
  unitNumber: requiredText(),
  locationGroup: requiredText(),
  size: optionalText(),
  dimensions: optionalText(),
  notes: optionalText(),
});
type UnitValues = z.infer<typeof unitSchema>;

export function CreateUnitDialog({
  unitType,
  onClose,
  testIdPrefix,
}: {
  unitType: "WAREHOUSE" | "SHOP";
  onClose: () => void;
  testIdPrefix: string;
}) {
  const apiBase = useApiBase();
  const { toast } = useToast();
  const form = useFormDialogForm(unitSchema, {
    unitNumber: "",
    locationGroup: "",
    size: "",
    dimensions: "",
    notes: "",
  });

  const create = useMutation({
    mutationFn: (values: UnitValues) => apiRequest("POST", apiBase + "/units", { ...values, unitType }),
    onSuccess: () => {
      toast({ title: "Unit created" });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      form={form}
      title={`Add New ${unitType === "WAREHOUSE" ? "Warehouse" : "Shop"}`}
      onSubmit={(values) => create.mutateAsync(values)}
      pending={create.isPending}
      submitLabel="Create"
      otherErrors="caller"
      contentTestId={`dialog-${testIdPrefix}-create`}
      submitTestId={`button-${testIdPrefix}-create-submit`}
      bodyClassName="gap-3"
    >
      <FormTextField
        control={form.control}
        name="unitNumber"
        label="Unit #"
        required
        testId={`input-${testIdPrefix}-unit-number`}
        inputProps={{ placeholder: "e.g. KOLWEZI A1" }}
      />
      <FormTextField
        control={form.control}
        name="locationGroup"
        label="Location Group"
        required
        transform={(value) => value.toUpperCase()}
        testId={`input-${testIdPrefix}-location`}
        inputProps={{ placeholder: "e.g. KOLWEZI / LSHI / KIWELE" }}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="size"
          label="Size"
          testId={`input-${testIdPrefix}-size`}
          inputProps={{ placeholder: "420 m²" }}
        />
        <FormTextField
          control={form.control}
          name="dimensions"
          label="Dimensions"
          testId={`input-${testIdPrefix}-dim`}
          inputProps={{ placeholder: "35 X 12" }}
        />
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label="Notes"
        testId={`input-${testIdPrefix}-notes`}
        textareaProps={{ rows: 2 }}
      />
    </FormDialog>
  );
}
