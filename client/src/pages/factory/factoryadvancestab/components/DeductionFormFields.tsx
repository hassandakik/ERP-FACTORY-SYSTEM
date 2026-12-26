import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useForm } from "react-hook-form";
// Extracted from ./DeductionsView.tsx
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FactoryWorker } from "@shared/schema";
import { useDeductionsViewState } from "./useDeductionsViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export type DeductionState = ReturnType<typeof useDeductionsViewState>;

export function AddDeductionDialog({
  addOpen,
  setAddOpen,
  form,
  setForm,
  workers,
  createMutation,
}: Pick<DeductionState, "addOpen" | "setAddOpen" | "form" | "setForm" | "workers" | "createMutation">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const dialog = useForm({ values: form, mode: "onChange" });
  const blocked = !form.workerId || !form.amount || !form.deductionDate;
  return (
    <FormDialog
      open={addOpen}
      onOpenChange={setAddOpen}
      form={dialog}
      title={t("factory-payroll.addWorkerDeduction")}
      description={t("factory-payroll.thisDeductionWillBe")}
      contentTestId="dialog-add-deduction"
      submitTestId="button-submit-deduction"
      submitLabel={t("factory-payroll.saveDeduction")}
      pending={createMutation.isPending}
      submitDisabled={blocked}
      otherErrors="caller"
      onSubmit={() => {
        if (!blocked) return createMutation.mutateAsync();
      }}
    >
      <DeductionFormFields {...{ form, setForm, workers }} />
    </FormDialog>
  );
}
function DeductionFormFields({ form, setForm, workers }: Pick<DeductionState, "form" | "setForm" | "workers">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>{t("factory-payroll.worker")}</Label>
        <Select value={form.workerId} onValueChange={(v) => setForm((f) => ({ ...f, workerId: v }))}>
          <SelectTrigger aria-label={t("factory-payroll.worker")} data-testid="select-deduction-worker">
            <SelectValue placeholder={t("factory-payroll.selectWorker")} />
          </SelectTrigger>
          <SelectContent>
            {(workers as FactoryWorker[])
              .filter((w) => w.active)
              .map((w) => (
                <SelectItem key={w.id} value={String(w.id)}>
                  {w.fullName}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="deduction-amount">{t("factory-payroll.amount")}</Label>
          <NumericInput
            id="deduction-amount"
            step="0.01"
            min="0.01"
            value={form.amount}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            placeholder="0.00"
            data-testid="input-deduction-amount"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="deduction-date">{t("factory-payroll.date")}</Label>
          <Input
            id="deduction-date"
            type="date"
            value={form.deductionDate}
            onChange={(e) => setForm((f) => ({ ...f, deductionDate: e.target.value }))}
            data-testid="input-deduction-date"
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="deduction-reason">{t("factory-payroll.reasonOptional")}</Label>
        <Input
          id="deduction-reason"
          value={form.reason}
          onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
          placeholder={t("factory-payroll.eGUniformEquipment")}
          data-testid="input-deduction-reason"
        />
      </div>
    </div>
  );
}
