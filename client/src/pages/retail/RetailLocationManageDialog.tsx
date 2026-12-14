// Rename or delete a retail location; extracted from ./RetailInventoryOverview.tsx and built on FormDialog.
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import type { Location } from "./retailInventoryTypes";

const DELETE_WORD = "DELETE";
const manageSchema = z.object({ name: z.string(), confirmation: z.string() });
type ManageValues = z.infer<typeof manageSchema>;

export type LocationAction = { location: Location; name: string } | { location: Location; remove: true };

function submittedAction(location: Location | null, deleteMode: boolean, values: ManageValues): LocationAction | null {
  if (!location) return null;
  if (deleteMode) return values.confirmation === DELETE_WORD ? { location, remove: true } : null;
  const name = values.name.trim();
  return name && name !== location.name ? { location, name } : null;
}

const MODE_COPY = {
  rename: {
    title: "retail.retailLocationManageDialog.manageLocation",
    description: "retail.retailLocationManageDialog.changeTheDisplayName",
    submit: "retail.retailLocationManageDialog.saveName",
    field: "name",
    label: "retail.retailLocationManageDialog.locationName",
    variant: undefined,
  },
  remove: {
    title: "retail.retailLocationManageDialog.deleteLocation",
    description: "retail.retailLocationManageDialog.onlyEmptyLocationsCanBeDeleted",
    submit: "retail.retailLocationManageDialog.deleteLocation",
    field: "confirmation",
    label: "retail.retailLocationManageDialog.typeDeleteToConfirm",
    variant: "destructive",
  },
} as const;

export function RetailLocationManageDialog({
  location,
  deleteMode,
  onDeleteMode,
  pending,
  onClose,
  onSubmit,
}: {
  location: Location | null;
  deleteMode: boolean;
  onDeleteMode: (value: boolean) => void;
  pending: boolean;
  onClose: () => void;
  onSubmit: (action: LocationAction) => Promise<unknown>;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const form = useFormDialogForm<ManageValues>(manageSchema, { name: "", confirmation: "" });
  const action = submittedAction(location, deleteMode, form.watch());
  const copy = MODE_COPY[deleteMode ? "remove" : "rename"];
  const switchMode = (value: boolean) => {
    form.setValue("confirmation", "");
    onDeleteMode(value);
  };
  return (
    <FormDialog
      open={!!location}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      form={form}
      title={t(copy.title)}
      description={
        <>
          {location?.name} ({location?.code}). {t(copy.description)}
        </>
      }
      resetValues={() => ({ name: location?.name ?? "", confirmation: "" })}
      confirmDiscard={false}
      otherErrors="caller"
      onSubmitError={() => undefined}
      pending={pending}
      submitDisabled={!action}
      submitVariant={copy.variant}
      submitLabel={t(copy.submit)}
      hideCancel
      extraActions={<ModeSwitch deleteMode={deleteMode} pending={pending} onSwitch={switchMode} />}
      onSubmit={async (values) => {
        const submitted = submittedAction(location, deleteMode, values);
        if (submitted) await onSubmit(submitted);
      }}
    >
      <FormTextField
        key={copy.field}
        control={form.control}
        name={copy.field}
        label={t(copy.label)}
        disabled={pending}
      />
    </FormDialog>
  );
}

function ModeSwitch({
  deleteMode,
  pending,
  onSwitch,
}: {
  deleteMode: boolean;
  pending: boolean;
  onSwitch: (value: boolean) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return deleteMode ? (
    <Button type="button" variant="outline" onClick={() => onSwitch(false)} disabled={pending}>
      {t("retail.retailLocationManageDialog.back")}
    </Button>
  ) : (
    <Button type="button" variant="destructive" onClick={() => onSwitch(true)} disabled={pending}>
      {t("retail.retailLocationManageDialog.deleteLocation")}
    </Button>
  );
}
