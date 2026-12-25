import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField, FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { confirmAction } from "@/components/ConfirmHost";
import type { PayrollRun, LedgerAccount } from "./types";
import { useClosedPayrollCorrection } from "./useClosedPayrollCorrection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

type CorrectionForm = ReturnType<typeof useClosedPayrollCorrection>["form"];

function ClosedPayrollCorrectionItems({ snapshot, form }: { snapshot: PayrollRun; form: CorrectionForm }) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <div className="max-h-[50vh] overflow-y-auto space-y-2">
      {snapshot.items.map((i) => (
        <div key={i.id} className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-center text-sm">
          <div>
            {i.employeeName}
            <p className="text-xs text-muted-foreground">
              {tNode("payroll.deductionsUsdPaidNet", {
                deduction: i.deduction,
                payrollDeduction: i.payrollDeduction,
                netPay: i.netPay,
              })}
            </p>
          </div>
          <FormTextField
            control={form.control}
            name={`salaries.${i.employeeId}`}
            label={t("payroll.correctedBaseSalary")}
            inputProps={{ inputMode: "decimal" }}
          />
          <FormTextField
            control={form.control}
            name={`deductions.${i.employeeId}`}
            label={t("payroll.correctedOneTime")}
            inputProps={{ inputMode: "decimal" }}
          />
        </div>
      ))}
    </div>
  );
}

export function ClosedPayrollCorrection({ run, cashAccounts }: { run: PayrollRun; cashAccounts: LedgerAccount[] }) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { open, setOpen, snapshot, form, m, startReview, options } = useClosedPayrollCorrection(run, cashAccounts);
  return (
    <>
      <Button size="sm" variant="outline" onClick={startReview}>
        {t("payroll.correctClosedPayroll")}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title={t("payroll.correctPaidPayroll", { id: String(run.id) })}
        description={t("payroll.keepHistoricalRun")}
        submitLabel="Post correction"
        pending={m.isPending}
        onSubmit={async (values) => {
          if (
            await confirmAction({
              title: "Post correction",
              description: "Post the reviewed salary payment difference in the current period?",
            })
          )
            m.mutate(values);
        }}
      >
        <ClosedPayrollCorrectionItems snapshot={snapshot} form={form} />
        <FormSelectField control={form.control} name="payment" label={t("payroll.fundingAccount")} options={options} />
        <FormTextareaField control={form.control} name="reason" label={t("payroll.reasonPayment")} required />
      </FormDialog>
    </>
  );
}
