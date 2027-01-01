import { Plus } from "lucide-react";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import { NO_WASTE_TYPE, wasteEntryPayload, type useWasteEntryForm, type WasteEntryPayload } from "./useWasteEntryForm";

interface WasteEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: ReturnType<typeof useWasteEntryForm>["form"];
  saving: boolean;
  onSave: (entry: WasteEntryPayload) => Promise<unknown>;
}

/** The "add waste" button and its dialog. */
/** The batch, supplier and container the waste came from, all optional. */
function WasteLinkFields({ control }: { control: WasteEntryDialogProps["form"]["control"] }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <>
      <FormNumberField
        control={control}
        name="mixBatchId"
        label={t("factory-raw.mixBatchIdOptional")}
        testId="input-waste-mix-batch-id"
      />
      <FormNumberField
        control={control}
        name="supplierId"
        label={t("factory-raw.supplierIdOptional")}
        testId="input-waste-supplier-id"
      />
      <FormNumberField
        control={control}
        name="containerId"
        label={t("factory-raw.containerIdOptional")}
        testId="input-waste-container-id"
      />
    </>
  );
}

export function WasteEntryDialog({ open, onOpenChange, form, saving, onSave }: WasteEntryDialogProps) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const { control } = form;
  return (
    <>
      <Button onClick={() => onOpenChange(true)} data-testid="button-add-waste">
        <Plus className="me-2 h-4 w-4" />
        {t("factory-raw.addWasteEntry")}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        form={form}
        // Closing keeps what was typed until it is saved.
        resetValues={() => form.getValues()}
        confirmDiscard={false}
        onSubmit={(values) => onSave(wasteEntryPayload(values))}
        otherErrors="caller"
        title={t("factory-raw.addWasteEntry")}
        submit={{ label: t("factory-raw.save"), pendingLabel: t("factory-raw.save"), testId: "button-submit-waste" }}
        pending={saving}
        cancel={{ hidden: true }}
      >
        <FormTextField
          control={control}
          name="date"
          label={t("factory-raw.date")}
          inputProps={{ type: "date" }}
          testId="input-waste-date"
        />
        <FormSelectField
          control={control}
          name="wasteType"
          label={t("factory-raw.wasteType")}
          testId="select-waste-type"
          options={[
            { value: NO_WASTE_TYPE, label: t("factory-raw.none2") },
            { value: "GARBAGE", label: t("factory-raw.garbage") },
            { value: "WIPERS", label: t("factory-raw.wipers") },
            { value: "OTHER", label: t("factory-raw.other") },
          ]}
        />
        <FormNumberField
          control={control}
          name="kg"
          label={t("factory-raw.kgWaste")}
          inputProps={{ step: "0.01" }}
          testId="input-waste-kg"
        />
        <FormTextareaField
          control={control}
          name="reason"
          label={t("factory-raw.reason")}
          testId="input-waste-reason"
        />
        <WasteLinkFields control={control} />
      </FormDialog>
    </>
  );
}
