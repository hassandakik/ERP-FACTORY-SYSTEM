import { saveErrorToast } from "@/lib/saveErrorToast";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState } from "react";
import { z } from "zod";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { PayrollRun, LedgerAccount } from "./types";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";
import { refreshLists } from "@/lib/refreshGroups";

const schema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, { error: () => payrollText("payroll.enterAtLeast3Characters") }),
  payment: z.string(),
  salaries: z.record(z.string(), z.string()),
  deductions: z.record(z.string(), z.string()),
});
type Values = z.infer<typeof schema>;

const initial = (r: PayrollRun): Values => ({
  reason: "",
  payment: String(r.managementCorrection?.paymentAccountId ?? r.paymentAccountId ?? ""),
  salaries: Object.fromEntries(r.items.map((i) => [String(i.employeeId), String(i.baseSalary)])),
  deductions: Object.fromEntries(r.items.map((i) => [String(i.employeeId), String(i.payrollDeduction ?? "0")])),
});

function buildCorrectionBody(snapshot: PayrollRun, values: Values) {
  return {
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
  };
}

function fundingOptions(originalFunding: number | null | undefined, cashAccounts: LedgerAccount[]) {
  return [
    ...(originalFunding != null && !cashAccounts.some((a) => a.id === originalFunding)
      ? [{ value: String(originalFunding), label: payrollText("payroll.originalAccount", { originalFunding }) }]
      : []),
    ...cashAccounts.map((a) => ({ value: String(a.id), label: a.name })),
  ];
}

/** Dialog state, form and posting mutation for correcting a closed payroll run. */
export function useClosedPayrollCorrection(run: PayrollRun, cashAccounts: LedgerAccount[]) {
  const { t } = useModuleTranslation(payrollCatalog);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<PayrollRun | null>(null);
  const snapshot = review ?? run;
  const originalFunding = snapshot.managementCorrection?.paymentAccountId ?? snapshot.paymentAccountId;
  const form = useFormDialogForm(schema, initial(run));
  const { toast } = useToast();
  const m = useRecordChangeMutation({
    mutationFn: async (values: Values) => {
      const r = await apiRequest("PATCH", API.payroll.runs.path + "/" + run.id, buildCorrectionBody(snapshot, values));
      return r.json();
    },
    onSuccess: (r) => {
      setOpen(false);
      refreshLists([{}]);
      toast({
        title: r.changed ? t("payroll.payrollCorrection") : t("payroll.noChanges"),
        description: r.changed ? t("payroll.currentPeriod", { delta: r.delta }) : t("payroll.noVoucherCreated"),
      });
    },
    onError: saveErrorToast(toast, { title: t("payroll.correctionFailed") }),
  });
  const startReview = () => {
    setReview(run);
    form.reset(initial(run));
    setOpen(true);
  };
  return { open, setOpen, snapshot, form, m, startReview, options: fundingOptions(originalFunding, cashAccounts) };
}
