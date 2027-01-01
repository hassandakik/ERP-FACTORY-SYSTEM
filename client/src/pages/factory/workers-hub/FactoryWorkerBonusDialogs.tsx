/** The two worker bonus windows: record a bonus as pending, and mark one as paid. */
import { z } from "zod";

import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { formatFixed } from "@/lib/format";
import { emptyWorkerBonus, today, type useFactoryWorkerBonusesTabState } from "./useFactoryWorkerBonusesTabState";

type State = ReturnType<typeof useFactoryWorkerBonusesTabState>;

const bonusSchema = z.object({
  workerId: requiredChoice(),
  bonusDate: z.string(),
  amount: numberText(),
  notes: z.string(),
});

export function AddWorkerBonusDialog({
  addMutation,
  addOpen,
  setAddOpen,
  workers,
  wrapAdminAction,
}: Pick<State, "addMutation" | "addOpen" | "setAddOpen" | "workers" | "wrapAdminAction">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const form = useFormDialogForm(bonusSchema, emptyWorkerBonus());
  return (
    <FormDialog
      open={addOpen}
      onOpenChange={setAddOpen}
      form={form}
      title={t("factory-staff.addWorkerBonus")}
      description={t("factory-staff.recordABonusFor")}
      resetValues={emptyWorkerBonus}
      onSubmit={(values) => wrapAdminAction(() => addMutation.mutate(values), t("factory-staff.creditBonus"))}
      pending={addMutation.isPending}
      submit={{ label: t("factory-staff.saveBonus"), testId: "button-confirm-add-worker-bonus" }}
      cancel={{ label: t("factory-staff.cancel") }}
      otherErrors="caller"
    >
      <FormSelectField
        control={form.control}
        name="workerId"
        label={t("factory-staff.worker")}
        required
        testId="select-add-worker"
        placeholder={t("factory-staff.selectWorker")}
        options={workers.map((w) => ({ value: String(w.id), label: w.fullName }))}
      />
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="bonusDate"
          label={t("factory-staff.date2")}
          testId="input-worker-bonus-date"
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-staff.amount")}
          required
          testId="input-worker-bonus-amount"
          inputProps={{ placeholder: "0.00" }}
        />
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-staff.notesOptional")}
        testId="input-worker-bonus-notes"
        textareaProps={{ placeholder: t("factory-staff.eGProductionBonus"), rows: 2 }}
      />
    </FormDialog>
  );
}

const paySchema = z.object({ cashAccountId: requiredChoice(), paidDate: z.string() });

export function PayWorkerBonusDialog({
  cashAccounts,
  payMutation,
  payOpen,
  setPayOpen,
  wrapAdminAction,
}: Pick<State, "cashAccounts" | "payMutation" | "payOpen" | "setPayOpen" | "wrapAdminAction">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const form = useFormDialogForm(paySchema, { cashAccountId: "", paidDate: today() });
  return (
    <FormDialog
      open={!!payOpen}
      onOpenChange={(open) => !open && setPayOpen(null)}
      form={form}
      title={t("factory-staff.markBonusAsPaid")}
      description={
        payOpen &&
        t("factory-staff.payingBonusOfTo", {
          amount: String(formatFixed(payOpen.amount)),
          workerName: String(payOpen.workerName),
        })
      }
      resetValues={() => ({ cashAccountId: "", paidDate: today() })}
      onSubmit={(values) => wrapAdminAction(() => payMutation.mutate(values), t("factory-staff.payBonus"))}
      pending={payMutation.isPending}
      submit={{ label: t("factory-staff.markPaid"), testId: "button-confirm-pay-bonus" }}
      cancel={{ label: t("factory-staff.cancel") }}
      otherErrors="caller"
    >
      <FormTextField
        control={form.control}
        name="paidDate"
        label={t("factory-staff.paymentDate")}
        testId="input-pay-date"
        inputProps={{ type: "date" }}
      />
      <FormAccountField
        control={form.control}
        name="cashAccountId"
        label={t("factory-staff.cashAccount")}
        required
        options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
        placeholder={t("factory-staff.selectAccount")}
        testId="select-pay-account"
      />
    </FormDialog>
  );
}

const deleteSchema = z.object({});

/** Stays open when the delete is refused, so it can be tried again; an administrator may be asked first. */
export function DeleteWorkerBonusDialog({
  deleteConfirm,
  deleteMutation,
  setDeleteConfirm,
  wrapAdminAction,
}: Pick<State, "deleteConfirm" | "deleteMutation" | "setDeleteConfirm" | "wrapAdminAction">) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const form = useFormDialogForm(deleteSchema, {});
  return (
    <FormDialog
      open={!!deleteConfirm}
      onOpenChange={(open) => !open && setDeleteConfirm(null)}
      form={form}
      title={t("factory-staff.deleteBonus")}
      description={tNode("factory-staff.deleteBonusOfFor", {
        deleteConfirm: deleteConfirm && formatFixed(deleteConfirm.amount),
        workerName: deleteConfirm?.workerName,
        value: deleteConfirm?.status === "paid" ? ` ${t("factory-staff.thisBonusWasPaid")}` : "",
      })}
      onSubmit={() =>
        wrapAdminAction(() => deleteConfirm && deleteMutation.mutate(deleteConfirm.id), t("factory-staff.reverseBonus"))
      }
      pending={deleteMutation.isPending}
      submit={{
        variant: "destructive",
        label: t("factory-staff.delete"),
        testId: "button-confirm-delete-worker-bonus",
      }}
      cancel={{ label: t("factory-staff.cancel") }}
      otherErrors="caller"
    >
      {null}
    </FormDialog>
  );
}
