import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField, FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { confirmAction } from "@/components/ConfirmHost";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { PayrollRun, LedgerAccount } from "./types";

const schema = z.object({
  reason: z.string().trim().min(3, "Enter at least 3 characters."),
  payment: z.string(),
  salaries: z.record(z.string(), z.string()),
  deductions: z.record(z.string(), z.string()),
});
type Values = z.infer<typeof schema>;

export function ClosedPayrollCorrection({ run, cashAccounts }: { run: PayrollRun; cashAccounts: LedgerAccount[] }) {
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<PayrollRun | null>(null);
  const snapshot = review ?? run;
  const originalFunding = snapshot.managementCorrection?.paymentAccountId ?? snapshot.paymentAccountId;
  const initial = (r: PayrollRun): Values => ({
    reason: "",
    payment: String(r.managementCorrection?.paymentAccountId ?? r.paymentAccountId ?? ""),
    salaries: Object.fromEntries(r.items.map((i) => [String(i.employeeId), String(i.baseSalary)])),
    deductions: Object.fromEntries(r.items.map((i) => [String(i.employeeId), String(i.payrollDeduction ?? "0")])),
  });
  const form = useFormDialogForm(schema, initial(run));
  const { toast } = useToast();
  const m = useMutation({
    mutationFn: async (values: Values) => {
      const r = await apiRequest("PATCH", "/api/payroll/runs/" + run.id, {
        action: "correct-closed",
        expectedRevision: snapshot.managementCorrection?.revision,
        notes: values.reason,
        ...(values.payment ? { paymentAccountId: Number(values.payment) } : {}),
        correctionItems: snapshot.items.map((i) => {
          const original = String(i.payrollDeduction ?? "0"),
            deduction = values.deductions[String(i.employeeId)];
          return {
            employeeId: i.employeeId,
            baseSalary: values.salaries[String(i.employeeId)] ?? i.baseSalary,
            ...(deduction === undefined || deduction === original ? {} : { payrollDeduction: deduction }),
          };
        }),
      });
      return r.json();
    },
    onSuccess: (r) => {
      setOpen(false);
      void queryClient.invalidateQueries();
      toast({
        title: r.changed ? "Payroll correction posted" : "No changes",
        description: r.changed ? `Current-period difference: USD ${r.delta}` : "No voucher was created.",
      });
    },
    onError: (e: Error) => toast({ title: "Correction failed", description: e.message, variant: "destructive" }),
  });
  const options = [
    ...(originalFunding != null && !cashAccounts.some((a) => a.id === originalFunding)
      ? [{ value: String(originalFunding), label: `Original account #${originalFunding}` }]
      : []),
    ...cashAccounts.map((a) => ({ value: String(a.id), label: a.name })),
  ];
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setReview(run);
          form.reset(initial(run));
          setOpen(true);
        }}
      >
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
        <FormSelectField control={form.control} name="payment" label="Funding account" options={options} />
        <FormTextareaField control={form.control} name="reason" label="Reason and payment evidence" required />
      </FormDialog>
    </>
  );
}
