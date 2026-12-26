import { useState, type Dispatch, type SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import type { PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { PayrollPaymentFx } from "./PayrollCurrencyControl";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** The bulk withdrawal dialog: one paying account, an amount per employee. */
export interface BulkWithdrawalController {
  bulkWithdrawalDialogOpen: boolean;
  setBulkWithdrawalDialogOpen: (open: boolean) => void;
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

export function useBulkWithdrawal(env: PayrollActionEnv): {
  openBulkWithdrawal: () => void;
  controller: BulkWithdrawalController;
} {
  const { t } = useModuleTranslation(payrollCatalog);
  const [bulkWithdrawalDialogOpen, setBulkWithdrawalDialogOpen] = useState(false);
  const [bulkWithdrawalDate, setBulkWithdrawalDate] = useState(toIsoLocalDate(new Date()));
  const [bulkWithdrawalNotes, setBulkWithdrawalNotes] = useState("");
  const [bulkWithdrawalAmounts, setBulkWithdrawalAmounts] = useState<Record<number, string>>({});
  const [bulkWithdrawalAccountType, setBulkWithdrawalAccountType] = useState<"bank" | "cash">("cash");
  const [bulkWithdrawalAccountId, setBulkWithdrawalAccountId] = useState("");

  const bulkWithdrawalMutation = useMutation({
    mutationFn: async (fx?: PayrollPaymentFx) => {
      env.assertCanChangeRecords();
      const withdrawals = Object.entries(bulkWithdrawalAmounts)
        .filter(([, amt]) => parseFloat(amt) > 0)
        .map(([empId, amount]) => ({ employeeId: parseInt(empId), amount }));
      return env.apiRequest("POST", "/api/payroll/bulk-withdraw-employees", {
        withdrawals,
        ...fx,
        date: bulkWithdrawalDate,
        notes: bulkWithdrawalNotes || "",
        paymentAccountType: bulkWithdrawalAccountType,
        paymentAccountId: bulkWithdrawalAccountId,
      });
    },
    onSuccess: () => {
      const count = Object.values(bulkWithdrawalAmounts).filter((amt) => parseFloat(amt) > 0).length;
      env.toast({
        title: t("payroll.saved"),
        description: t("payroll.processedWithdrawals", { count: String(count) }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.employees.list.path, env.companyId] });
      setBulkWithdrawalDialogOpen(false);
      setBulkWithdrawalAmounts({});
    },
    onError: env.showError(t("payroll.saveFailed")),
  });

  return {
    openBulkWithdrawal: () => {
      setBulkWithdrawalAmounts({});
      setBulkWithdrawalAccountId("");
      setBulkWithdrawalDialogOpen(true);
    },
    controller: {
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
