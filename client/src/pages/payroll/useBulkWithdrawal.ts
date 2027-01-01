import type { UseFormReturn } from "react-hook-form";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useState, type Dispatch, type SetStateAction } from "react";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import type { PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { PayrollPaymentFx } from "./PayrollCurrencyControl";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { payrollText } from "@/i18n/catalog/payroll";

/** The bulk withdrawal dialog: one paying account, an amount per employee. */
export interface BulkWithdrawalController {
  bulkWithdrawalDialogOpen: boolean;
  setBulkWithdrawalDialogOpen: (open: boolean) => void;
  bulkWithdrawalForm: UseFormReturn<BulkWithdrawalForm>;
  bulkWithdrawalDate: string;
  setBulkWithdrawalDate: (date: string) => void;
  bulkWithdrawalAccountType: "bank" | "cash";
  setBulkWithdrawalAccountType: (type: "bank" | "cash") => void;
  bulkWithdrawalAccountId: string;
  setBulkWithdrawalAccountId: (accountId: string) => void;
  bulkWithdrawalNotes: string;
  setBulkWithdrawalNotes: (notes: string) => void;
  bulkWithdrawalAmounts: Record<number, string>;
  setBulkWithdrawalAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  bulkWithdrawalMutation: PayrollMutation<PayrollPaymentFx | undefined>;
}

const bulkWithdrawalSchema = z.object({
  bulkWithdrawalDate: z.string(),
  bulkWithdrawalNotes: z.string(),
  bulkWithdrawalAmounts: z.custom<Record<number, string>>(),
  bulkWithdrawalAccountType: z.enum(["bank", "cash"]),
  bulkWithdrawalAccountId: z.string(),
});

type BulkWithdrawalForm = z.input<typeof bulkWithdrawalSchema>;

const positiveWithdrawals = (amounts: Record<number, string>) =>
  Object.entries(amounts)
    .filter(([, amt]) => parseFloat(amt) > 0)
    .map(([empId, amount]) => ({ employeeId: parseInt(empId), amount }));

/** How many withdrawals were recorded. */
const withdrawalsSavedMessage = (count: number) => ({
  title: payrollText("payroll.saved"),
  description: payrollText("payroll.processedWithdrawals", { count: String(count) }),
});

export function useBulkWithdrawal(env: PayrollActionEnv): {
  openBulkWithdrawal: () => void;
  controller: BulkWithdrawalController;
} {
  const [bulkWithdrawalDialogOpen, setBulkWithdrawalDialogOpen] = useState(false);
  const bulkWithdrawalForm = useFormDialogForm(bulkWithdrawalSchema, {
    bulkWithdrawalDate: toIsoLocalDate(new Date()),
    bulkWithdrawalNotes: "",
    bulkWithdrawalAmounts: {},
    bulkWithdrawalAccountType: "cash",
    bulkWithdrawalAccountId: "",
  });
  const [bulkWithdrawalDate, setBulkWithdrawalDate] = useFormDialogValue(bulkWithdrawalForm, "bulkWithdrawalDate");
  const [bulkWithdrawalNotes, setBulkWithdrawalNotes] = useFormDialogValue(bulkWithdrawalForm, "bulkWithdrawalNotes");
  const [bulkWithdrawalAmounts, setBulkWithdrawalAmounts] = useFormDialogValue(
    bulkWithdrawalForm,
    "bulkWithdrawalAmounts"
  );
  const [bulkWithdrawalAccountType, setBulkWithdrawalAccountType] = useFormDialogValue(
    bulkWithdrawalForm,
    "bulkWithdrawalAccountType"
  );
  const [bulkWithdrawalAccountId, setBulkWithdrawalAccountId] = useFormDialogValue(
    bulkWithdrawalForm,
    "bulkWithdrawalAccountId"
  );

  const bulkWithdrawalMutation = usePayrollSaveAction({
    mutationFn: async (fx?: PayrollPaymentFx) => {
      env.assertCanChangeRecords();
      return env.apiRequest("POST", "/api/payroll/bulk-withdraw-employees", {
        withdrawals: positiveWithdrawals(bulkWithdrawalAmounts),
        ...fx,
        date: bulkWithdrawalDate,
        notes: bulkWithdrawalNotes || "",
        paymentAccountType: bulkWithdrawalAccountType,
        paymentAccountId: bulkWithdrawalAccountId,
      });
    },
    invalidate: [[API.employees.list.path, env.companyId]],
    success: () => withdrawalsSavedMessage(positiveWithdrawals(bulkWithdrawalAmounts).length),
    onSaved: () => {
      setBulkWithdrawalDialogOpen(false);
      setBulkWithdrawalAmounts({});
    },
    errorTitle: payrollText("payroll.saveFailed"),
  });

  return {
    openBulkWithdrawal: () => {
      bulkWithdrawalForm.reset({
        ...bulkWithdrawalForm.getValues(),
        bulkWithdrawalAmounts: {},
        bulkWithdrawalAccountId: "",
      });
      setBulkWithdrawalDialogOpen(true);
    },
    controller: {
      bulkWithdrawalForm,
      bulkWithdrawalDialogOpen,
      setBulkWithdrawalDialogOpen,
      bulkWithdrawalDate,
      setBulkWithdrawalDate,
      bulkWithdrawalAccountType,
      setBulkWithdrawalAccountType,
      bulkWithdrawalAccountId,
      setBulkWithdrawalAccountId,
      bulkWithdrawalNotes,
      setBulkWithdrawalNotes,
      bulkWithdrawalAmounts,
      setBulkWithdrawalAmounts,
      bulkWithdrawalMutation,
    },
  };
}
