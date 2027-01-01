import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import { PayrollPreviewDialog } from "./PayrollPreviewDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";

export function PayrollRunDialogs({ payroll }: { payroll: FactoryPayrollState }) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  const { t } = useModuleTranslation(factoryCatalog);
  const { periodStart, periodEnd, daysCount, bonusPerWorker, cashAccountId, notes } = payroll.runForm;
  const values = { periodStart, periodEnd, daysCount, bonusPerWorker, cashAccountId, notes };
  const form = useLinkedDialogForm(values);
  const set = (field: keyof typeof values) => (value: string) => payroll.setRunForm((f) => ({ ...f, [field]: value }));
  return (
    <>
      {/* Run Payroll Dialog */}
      <FormDialog
        open={payroll.runOpen}
        onOpenChange={payroll.setRunOpen}
        form={form}
        title={t("factory.payrollRunDialogs.runPayroll")}
        description={t("factory.payrollRunDialogs.configureThePayrollPeriodAndSettings")}
        onSubmit={() => payroll.previewMutation.mutate()}
        pending={payroll.previewMutation.isPending}
        submit={{
          label: (
            <>
              <ChevronDown className="h-4 w-4 me-2" />
              {mt("factory-payroll.preview")}
            </>
          ),
          pendingLabel: mt("factory-payroll.loading"),
          testId: "button-preview-payroll",
        }}
        cancel={{ label: t("factory.payrollRunDialogs.cancel") }}
        otherErrors="caller"
        contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
        contentTestId="dialog-run-payroll"
      >
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
          <FormTextField
            control={form.control}
            name="periodStart"
            label={t("factory.payrollRunDialogs.periodStart")}
            onValueChange={set("periodStart")}
            inputProps={{ type: "date" }}
            testId="input-period-start"
          />
          <FormTextField
            control={form.control}
            name="periodEnd"
            label={t("factory.payrollRunDialogs.periodEnd")}
            onValueChange={set("periodEnd")}
            inputProps={{ type: "date" }}
            testId="input-period-end"
          />
          <FormNumberField
            control={form.control}
            name="daysCount"
            label={t("factory.payrollRunDialogs.daysCountAuto")}
            onValueChange={set("daysCount")}
            inputProps={{ placeholder: t("factory.payrollRunDialogs.autoCalculated") }}
            testId="input-days-count"
          />
          <FormNumberField
            control={form.control}
            name="bonusPerWorker"
            label={t("factory.payrollRunDialogs.bonusPerWorker")}
            onValueChange={set("bonusPerWorker")}
            inputProps={{ step: "0.01" }}
            testId="input-bonus"
          />
        </div>
        <MachineAttendanceOption payroll={payroll} />
        <FormAccountField
          control={form.control}
          name="cashAccountId"
          label={t("factory.payrollRunDialogs.cashAccountOptionalUsedAtPayment")}
          options={(payroll.cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
          onValueChange={set("cashAccountId")}
          placeholder={t("factory.payrollRunDialogs.selectAccountOptional")}
          testId="select-cash-account"
        />
        <RunWorkersChoice payroll={payroll} />
        <FormTextField
          control={form.control}
          name="notes"
          label={t("factory.payrollRunDialogs.notesOptional")}
          onValueChange={set("notes")}
          inputProps={{ placeholder: t("factory.payrollRunDialogs.eGMarch2026Payroll") }}
          testId="input-payroll-notes"
        />
      </FormDialog>
      {/* Preview Dialog */}
      <PayrollPreviewDialog payroll={payroll} />
    </>
  );
}

/** Pays Hourly and Daily workers from approved terminal hours instead of the manual register. */
function MachineAttendanceOption({ payroll }: { payroll: FactoryPayrollState }) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="rounded-md border p-3 space-y-1">
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox
          checked={payroll.runForm.useApprovedMachineHours}
          onCheckedChange={(value) => payroll.setRunForm((f) => ({ ...f, useApprovedMachineHours: value === true }))}
        />
        {t("factory.payrollRunDialogs.useApprovedMachineAttendanceHourlyDaily")}
      </label>
      <p className="text-xs text-muted-foreground">{t("factory.payrollRunDialogs.requiresEveryDateInThePeriod")}</p>
    </div>
  );
}

function RunWorkersChoice({ payroll }: { payroll: FactoryPayrollState }) {
  const { t, tNode } = useModuleTranslation(factoryCatalog);
  return (
    <div className="space-y-2">
      <Label className="text-xs">{t("factory.payrollRunDialogs.workers")}</Label>
      <div className="flex gap-3">
        <Button
          type="button"
          variant={payroll.runForm.targetAll ? "default" : "outline"}
          size="sm"
          onClick={() => payroll.setRunForm((f) => ({ ...f, targetAll: true, pickedWorkerIds: [] }))}
          data-testid="button-all-workers"
        >
          {tNode("factory.payrollRunDialogs.allActive", { count: payroll.activeWorkers.length })}
        </Button>
        <Button
          type="button"
          variant={!payroll.runForm.targetAll ? "default" : "outline"}
          size="sm"
          onClick={() => payroll.setRunForm((f) => ({ ...f, targetAll: false }))}
          data-testid="button-select-workers"
        >
          {t("factory.payrollRunDialogs.selectWorkers")}
        </Button>
      </div>
      {!payroll.runForm.targetAll && (
        <div className="max-h-40 overflow-y-auto border rounded-md p-2 space-y-1">
          {payroll.activeWorkers.map((w) => (
            <div key={w.id} className="flex items-center gap-2">
              <Checkbox
                id={`worker-${w.id}`}
                checked={payroll.runForm.pickedWorkerIds.includes(w.id)}
                onCheckedChange={(v) =>
                  payroll.setRunForm((f) => ({
                    ...f,
                    pickedWorkerIds: v ? [...f.pickedWorkerIds, w.id] : f.pickedWorkerIds.filter((id) => id !== w.id),
                  }))
                }
                data-testid={`checkbox-worker-${w.id}`}
              />
              <label htmlFor={`worker-${w.id}`} className="text-sm cursor-pointer">
                {w.fullName} — {w.position || "—"}
              </label>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
