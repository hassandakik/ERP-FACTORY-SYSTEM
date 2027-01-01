// Extracted from ./PropertyRentalPage.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { z } from "zod";

import type { ClientErrorLike } from "@/lib/clientError";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog } from "@/i18n/catalog/properties";

const groupSchema = z.object({ name: requiredText() });

export function RenameLocationGroupDialog({
  renameLocationGroup,
  setRenameGroup,
  testIdPrefix,
  renameGroup,
}: {
  renameLocationGroup: UseMutationResult<Response, ClientErrorLike, { unitId: number; locationGroup: string }, unknown>;
  setRenameGroup: Dispatch<SetStateAction<{ name: string; unitId: number; count: number } | null>>;
  testIdPrefix: string;
  renameGroup: { name: string; unitId: number; count: number };
}) {
  const { t } = useModuleTranslation(propertiesCatalog);
  const form = useFormDialogForm(groupSchema, { name: renameGroup.name });
  const name = form.watch("name");
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && setRenameGroup(null)}
      form={form}
      title={t("properties.renameLocationGroup")}
      resetValues={{ name: renameGroup.name }}
      onSubmit={async (values) => {
        await renameLocationGroup.mutateAsync({ unitId: renameGroup.unitId, locationGroup: values.name });
      }}
      pending={renameLocationGroup.isPending}
      submit={{
        disabled: name.trim().toUpperCase() === renameGroup.name.toUpperCase(),
        label: t("properties.renameUnits", { count: String(renameGroup.count) }),
        testId: `button-${testIdPrefix}-save-group`,
      }}
      otherErrors="caller"
      contentTestId={`dialog-${testIdPrefix}-rename-group`}
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("properties.groupName")}
        testId={`input-${testIdPrefix}-rename-group`}
        description={t("properties.renamesThisLocationFor")}
        inputProps={{ maxLength: 120 }}
      />
    </FormDialog>
  );
}
