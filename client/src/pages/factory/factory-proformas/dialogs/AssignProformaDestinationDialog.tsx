/** Header-only destination assignment; never re-saves or reprices proforma lines. */
import { z } from "zod";

import type { useFactoryProformasModel } from "../../factoryproformas/useFactoryProformasModel";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";

type Model = ReturnType<typeof useFactoryProformasModel>;

const destinationSchema = z.object({ destination: requiredText() });

export function AssignProformaDestinationDialog({
  destinationProforma,
  setDestinationProforma,
  destinationValue,
  assignDestinationMutation,
}: {
  destinationProforma: Model["destinationProforma"];
  setDestinationProforma: Model["setDestinationProforma"];
  destinationValue: Model["destinationValue"];
  assignDestinationMutation: Model["assignDestinationMutation"];
}) {
  const form = useFormDialogForm(destinationSchema, { destination: "" });
  return (
    <FormDialog
      open={!!destinationProforma}
      onOpenChange={(open) => {
        if (!open) setDestinationProforma(null);
      }}
      form={form}
      title={destinationProforma?.destination ? "Change Destination" : "Assign Destination"}
      description={
        <>
          {destinationProforma?.name || "This proforma"} will use agreed prices saved for the selected destination.
          Linking it will not change any existing item prices or quantities.
        </>
      }
      resetValues={() => ({ destination: destinationValue })}
      onSubmit={async (values) => {
        if (!destinationProforma) return;
        await assignDestinationMutation.mutateAsync({ id: destinationProforma.id, destination: values.destination });
      }}
      pending={assignDestinationMutation.isPending}
      submitLabel="Save Destination"
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-save-proforma-destination"
    >
      <FormTextField
        control={form.control}
        name="destination"
        label="Destination"
        required
        testId="input-assign-proforma-destination"
        description="Saved prices for this destination can be applied separately in Edit Proforma."
        inputProps={{ placeholder: "e.g. L'SHI, MALI, KINSHASA", list: "assign-proforma-destinations", autoFocus: true }}
      />
      <datalist id="assign-proforma-destinations">
        <option value="L'SHI" />
        <option value="MALI" />
        <option value="KINSHASA" />
      </datalist>
    </FormDialog>
  );
}
