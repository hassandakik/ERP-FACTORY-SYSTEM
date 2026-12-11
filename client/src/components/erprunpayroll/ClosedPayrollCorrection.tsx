import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField, FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { confirmAction } from "@/components/ConfirmHost";
import type { PayrollRun, LedgerAccount } from "./types";
import { useClosedPayrollCorrection } from "./useClosedPayrollCorrection";

type CorrectionForm = ReturnType<typeof useClosedPayrollCorrection>["form"];

function ClosedPayrollCorrectionItems({ snapshot, form }: { snapshot: PayrollRun; form: CorrectionForm }) {
  return (
    <div className="max-h-[50vh] overflow-y-auto space-y-2">
      {snapshot.items.map((i) => (
        <div key={i.id} className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-center text-sm">
          <div>
            {i.employeeName}
            <p className="text-xs text-muted-foreground">
              Deductions: USD {i.deduction} + {i.payrollDeduction} · Paid net: {i.netPay}
            </p>
          </div>
          <FormTextField
            control={form.control}
            name={`salaries.${i.employeeId}`}
            label="Corrected base salary (USD)"
            inputProps={{ inputMode: "decimal" }}
          />
          <FormTextField
            control={form.control}
            name={`deductions.${i.employeeId}`}
            label="Corrected one-time deduction (USD)"
            inputProps={{ inputMode: "decimal" }}
          />
        </div>
      ))}
    </div>
  );
}

export function ClosedPayrollCorrection({ run, cashAccounts }: { run: PayrollRun; cashAccounts: LedgerAccount[] }) {
  const { open, setOpen, snapshot, form, m, startReview, options } = useClosedPayrollCorrection(run, cashAccounts);
  return (
    <>
      <Button size="sm" variant="outline" onClick={startReview}>
        Correct closed payroll
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title={`Correct paid payroll #${run.id}`}
        description="Keep the historical run and advance deductions. Refund an original run-linked worker deduction only if its source rows match. The reviewed salary payment difference posts on the current open date."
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
        <FormSelectField control={form.control} name="payment" label="Funding account" options={options} />
        <FormTextareaField control={form.control} name="reason" label="Reason and payment evidence" required />
      </FormDialog>
    </>
  );
}
