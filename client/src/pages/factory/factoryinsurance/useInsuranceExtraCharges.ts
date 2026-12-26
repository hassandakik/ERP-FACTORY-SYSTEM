// Extracted from ../useFactoryInsuranceState.tsx: the Extra Charges form (one
// reducer instead of nine separate useState fields), its account pickers and the
// posting mutation.
import { defined } from "@shared/defined";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { getQueryFn, apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import type { useToast } from "@/hooks/use-toast";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";
export interface LedgerAccountOption {
  id: number;
  name: string;
  code?: string | null;
}

export interface ExtraChargeForm {
  date: string;
  amount: string;
  /** Ledger account ids as the pickers hold them; empty until chosen. */
  debitAccountId: string;
  creditAccountId: string;
  notes: string;
}

/** Today's calendar date where the user is (not UTC, which can be a day off). */
export const localToday = () => toIsoLocalDate(new Date());

export const emptyExtraChargeForm = (): ExtraChargeForm => ({
  date: localToday(),
  amount: "",
  debitAccountId: "",
  creditAccountId: "",
  notes: "",
});

type ToastFn = ReturnType<typeof useToast>["toast"];

/** Ledger accounts for the pickers, plus the Insurance Expense account and its balance. */
function useInsuranceLedgerAccounts() {
  const { selectedCompany } = useCompany();
  const { data: ledgerAccounts = [] } = useQuery<LedgerAccountOption[]>({
    queryKey: [API.ledgerAccounts.pickerWithHidden.path, selectedCompany?.id],
    enabled: !!selectedCompany,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  // Find the Insurance Expense account dynamically from the fetched accounts list
  const insuranceExpenseAccount = useMemo(
    () => ledgerAccounts.find((a) => a.name === "Insurance Expense"),
    [ledgerAccounts]
  );
  const { data: insExpenseBalance } = useQuery<{ balance: number }>({
    queryKey: ["/api/accounts/ledger", selectedCompany?.id, insuranceExpenseAccount?.id, "balance"],
    queryFn: (context) =>
      getQueryFn<{ balance: number }>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/accounts/ledger/${defined(insuranceExpenseAccount, "insurance expense account").id}/balance`],
      }),
    enabled: !!selectedCompany && !!insuranceExpenseAccount?.id,
    staleTime: 30_000,
  });
  return { ledgerAccounts, insuranceExpenseAccount, insExpenseBalance };
}

export function useInsuranceExtraCharges(recordChanges: ExistingRecordChangeAccess, toast: ToastFn) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const [showExtraCharges, setShowExtraCharges] = useState(false);
  const [form, setForm] = useState(emptyExtraChargeForm);
  const setField = (field: keyof ExtraChargeForm, value: string) => setForm((prev) => ({ ...prev, [field]: value }));
  // Reuse the request ID when retrying an unchanged form after a network error.
  const extraChargeRequestRef = useRef<{ fingerprint: string; id: string } | null>(null);
  const { ledgerAccounts, insuranceExpenseAccount, insExpenseBalance } = useInsuranceLedgerAccounts();

  const extraChargesMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const amt = parseFloat(form.amount);
      if (!form.debitAccountId || !form.creditAccountId || isNaN(amt) || amt <= 0)
        throw new Error(t("factory-staff.fillInAllFields"));
      if (form.debitAccountId === form.creditAccountId) throw new Error(t("factory-staff.debitAndCreditAccounts"));
      const fingerprint = JSON.stringify({ ...form, amount: amt.toFixed(2) });
      if (extraChargeRequestRef.current?.fingerprint !== fingerprint) {
        extraChargeRequestRef.current = { fingerprint, id: crypto.randomUUID() };
      }
      return apiRequest("POST", "/api/insurance/extra-charges", {
        voucherDate: form.date,
        amount: amt.toFixed(2),
        debitAccountId: Number(form.debitAccountId),
        creditAccountId: Number(form.creditAccountId),
        notes: form.notes,
        clientRequestId: extraChargeRequestRef.current.id,
      });
    },
    onSuccess: () => {
      extraChargeRequestRef.current = null;
      void queryClient.invalidateQueries({ queryKey: ["/api/accounts/ledger"] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      setShowExtraCharges(false);
      setForm(emptyExtraChargeForm());
      toast({ title: t("factory-staff.extraChargePosted"), description: t("factory-staff.voucherCreatedAndVisible") });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.saveFailed") }),
  });

  return {
    showExtraCharges,
    setShowExtraCharges,
    form,
    setField,
    ledgerAccounts,
    insuranceExpenseAccount,
    insExpenseBalance,
    extraChargesMutation,
  };
}
