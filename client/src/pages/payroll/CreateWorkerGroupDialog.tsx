import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
import { EMPTY_WORKER_GROUP, type WorkerGroupsController } from "./useWorkerGroups";

/** Name and description of a new worker group. */
export function CreateWorkerGroupDialog({
  groups,
  canCreateWorkerGroup,
}: {
  groups: WorkerGroupsController;
  canCreateWorkerGroup: boolean;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { workerGroupForm: form, createWorkerGroupMutation } = groups;
  return (
    <FormDialog
      open={groups.createWorkerGroupDialogOpen}
      onOpenChange={groups.setCreateWorkerGroupDialogOpen}
      form={form}
      resetValues={EMPTY_WORKER_GROUP}
      title={t("payroll.createGroup")}
      onSubmit={() => createWorkerGroupMutation.mutateAsync()}
      otherErrors="caller"
      submit={{
        hidden: !canCreateWorkerGroup,
        disabled: !form.watch("workerGroupName").trim(),
        label: t("payroll.createGroup"),
        pendingLabel: t("payroll.createGroup"),
        testId: "button-submit-worker-group",
      }}
      pending={createWorkerGroupMutation.isPending}
      cancel={{ label: t("payroll.cancel"), testId: "button-cancel-worker-group" }}
      contentTestId="dialog-create-worker-group"
    >
      <FormTextField
        control={form.control}
        name="workerGroupName"
        label={t("payroll.groupName")}
        inputProps={{ placeholder: t("payroll.eGLubumbashiWorkers") }}
        testId="input-worker-group-name"
      />
      <FormTextField
        control={form.control}
        name="workerGroupDescription"
        label={t("payroll.descriptionOptional")}
        inputProps={{ placeholder: t("payroll.briefDescriptionOfThe") }}
        testId="input-worker-group-description"
      />
    </FormDialog>
  );
}
