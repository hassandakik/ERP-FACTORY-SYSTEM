import { SalaryCurrencySelector } from "./SalaryCurrencySelector";
// Extracted from ./WorkerDialogs.tsx
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Checkbox } from "@/components/ui/checkbox";
import type { WorkerRecordsController } from "./useWorkerRecords";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function EditWorkerDialog({
  recordChanges,
  editWorkerDialogOpen,
  setEditWorkerDialogOpen,
  selectedWorkerForEdit,
  editWorkerForm,
  updateWorkerMutation,
}: {
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  editWorkerDialogOpen: WorkerRecordsController["editWorkerDialogOpen"];
  setEditWorkerDialogOpen: WorkerRecordsController["setEditWorkerDialogOpen"];
  selectedWorkerForEdit: WorkerRecordsController["selectedWorkerForEdit"];
  editWorkerForm: WorkerRecordsController["editWorkerForm"];
  updateWorkerMutation: WorkerRecordsController["updateWorkerMutation"];
}) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <FormDialog
      open={editWorkerDialogOpen}
      onOpenChange={setEditWorkerDialogOpen}
      form={editWorkerForm}
      title={t("payroll.editWorker")}
      description={tNode("payroll.updateWorkerInformation", {
        firstName: selectedWorkerForEdit?.firstName,
        lastName: selectedWorkerForEdit?.lastName,
      })}
      onSubmit={(data) => (selectedWorkerForEdit ? updateWorkerMutation.mutateAsync(data) : undefined)}
      pending={updateWorkerMutation.isPending}
      hideSubmit={!recordChanges.allowed}
      submitLabel={t("payroll.updateWorker")}
      pendingLabel={t("payroll.updating")}
      otherErrors="caller"
      confirmDiscard={false}
      contentTestId="dialog-edit-worker"
      submitTestId="button-submit-edit-worker"
      cancelTestId="button-cancel-edit-worker"
    >
      <EditWorkerNameFields editWorkerForm={editWorkerForm} />

      <FormField
        control={editWorkerForm.control}
        name="code"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.workerCode")}</FormLabel>
            <FormControl>
              <Input {...field} data-testid="input-edit-worker-code" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={editWorkerForm.control}
        name="monthlySalary"
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              {tNode("payroll.monthlySalaryLabel", { watch: editWorkerForm.watch("salaryCurrency") ?? "USD" })}
            </FormLabel>
            <SalaryCurrencySelector
              currency={editWorkerForm.watch("salaryCurrency") ?? "USD"}
              rate={editWorkerForm.watch("salaryExchangeRate")}
              amount={field.value ?? ""}
              onChange={(currency, rate, amount) => {
                editWorkerForm.setValue("salaryCurrency", currency);
                editWorkerForm.setValue("salaryExchangeRate", rate);
                field.onChange(amount);
              }}
            />
            <FormControl>
              <NumericInput step="0.01" {...field} data-testid="input-edit-worker-salary" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={editWorkerForm.control}
        name="department"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.departmentOptional")}</FormLabel>
            <FormControl>
              <Input {...field} data-testid="input-edit-worker-department" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={editWorkerForm.control}
        name="active"
        render={({ field }) => (
          <FormItem className="flex items-center gap-2">
            <FormControl>
              <Checkbox
                checked={field.value}
                onCheckedChange={field.onChange}
                data-testid="checkbox-edit-worker-active"
              />
            </FormControl>
            <FormLabel className="mt-0!">{t("payroll.active")}</FormLabel>
            <FormMessage />
          </FormItem>
        )}
      />
    </FormDialog>
  );
}

function EditWorkerNameFields({ editWorkerForm }: { editWorkerForm: WorkerRecordsController["editWorkerForm"] }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <FormField
        control={editWorkerForm.control}
        name="firstName"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.firstName")}</FormLabel>
            <FormControl>
              <Input {...field} data-testid="input-edit-worker-firstname" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={editWorkerForm.control}
        name="lastName"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.lastName")}</FormLabel>
            <FormControl>
              <Input {...field} data-testid="input-edit-worker-lastname" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
