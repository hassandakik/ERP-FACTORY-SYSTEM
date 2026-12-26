/** Header-only destination assignment; never re-saves or reprices proforma lines. */
import { z } from "zod";

import type { useFactoryProformasModel } from "../../factoryproformas/useFactoryProformasModel";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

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
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const form = useFormDialogForm(destinationSchema, { destination: "" });
  return (
    <FormDialog
      open={!!destinationProforma}
      onOpenChange={(open) => {
        if (!open) setDestinationProforma(null);
      }}
      form={form}
      title={
        destinationProforma?.destination ? t("factory-sales.changeDestination") : t("factory-sales.assignDestination")
      }
      description={
        <>
          {tNode("factory-sales.willUseAgreedPrices", {
            name: destinationProforma?.name || t("factory-sales.thisProforma"),
          })}
        </>
      }
      resetValues={() => ({ destination: destinationValue })}
      onSubmit={async (values) => {
        if (!destinationProforma) return;
        await assignDestinationMutation.mutateAsync({ id: destinationProforma.id, destination: values.destination });
      }}
      pending={assignDestinationMutation.isPending}
      submitLabel={t("factory-sales.saveDestination")}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-save-proforma-destination"
    >
      <FormTextField
        control={form.control}
        name="destination"
        label={t("factory-sales.destination2")}
        required
        testId="input-assign-proforma-destination"
        description={t("factory-sales.savedPricesForThis")}
        inputProps={{ placeholder: t("factory-sales.eGLShi"), list: "assign-proforma-destinations", autoFocus: true }}
      />
      <datalist id="assign-proforma-destinations">
        <option value="L'SHI" />
        <option value="MALI" />
        <option value="KINSHASA" />
      </datalist>
    </FormDialog>
  );
}
