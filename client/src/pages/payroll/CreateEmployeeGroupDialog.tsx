import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import type { EmployeeGroupsController } from "./useEmployeeGroups";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** Names a new employee group. */
export function CreateEmployeeGroupDialog({
  createGroupDialogOpen,
  setCreateGroupDialogOpen,
  createGroupForm,
  createGroupMutation,
  canCreateGroup,
}: Pick<
  EmployeeGroupsController,
  "createGroupDialogOpen" | "setCreateGroupDialogOpen" | "createGroupForm" | "createGroupMutation"
> & { canCreateGroup: boolean }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <FormDialog
      open={createGroupDialogOpen}
      onOpenChange={setCreateGroupDialogOpen}
      form={createGroupForm}
      title={t("payroll.createEmployeeGroup")}
      description={t("payroll.createANewGroup")}
      resetValues={{ name: "", description: "" }}
      onSubmit={(data) => createGroupMutation.mutateAsync(data)}
      submit={{
        hidden: !canCreateGroup,
        label: t("payroll.createGroup"),
        pendingLabel: t("payroll.creating"),
        testId: "button-submit-group",
      }}
      otherErrors="caller"
      confirmDiscard={false}
      contentTestId="dialog-create-group"
      cancel={{ testId: "button-cancel-group" }}
    >
      <FormTextField
        control={createGroupForm.control}
        name="name"
        label={t("payroll.groupName")}
        testId="input-group-name"
        inputProps={{ placeholder: t("payroll.eGWarehouseTeam") }}
      />
      <FormTextareaField
        control={createGroupForm.control}
        name="description"
        label={t("payroll.descriptionOptional")}
        testId="input-group-description"
        textareaProps={{ placeholder: t("payroll.briefDescriptionOfThe") }}
      />
    </FormDialog>
  );
}
