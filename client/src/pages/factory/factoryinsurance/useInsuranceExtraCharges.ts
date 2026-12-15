// Extracted from ../useFactoryInsuranceState.tsx: the Extra Charges form (one
// reducer instead of nine separate useState fields), its account pickers and the
// posting mutation.
import { defined } from "@shared/defined";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ClientErrorLike } from "@/lib/clientError";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type RefObject,
  type SetStateAction,
} from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { getQueryFn, apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import type { useToast } from "@/hooks/use-toast";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
export interface LedgerAccountOption {
  id: number;
  name: string;
  code?: string | null;
}

export interface ExtraChargeForm {
  date: string;
  amount: string;
  drId: number | null;
  crId: number | null;
  drSearch: string;
  crSearch: string;
  drOpen: boolean;
  crOpen: boolean;
  notes: string;
}

type ExtraChargeAction =
  | {
      [K in keyof ExtraChargeForm]: { type: "set"; field: K; value: SetStateAction<ExtraChargeForm[K]> };
    }[keyof ExtraChargeForm]
  | { type: "reset" };

/** Today's calendar date where the user is (not UTC, which can be a day off). */
export const localToday = () => toIsoLocalDate(new Date());

export const emptyExtraChargeForm = (): ExtraChargeForm => ({
  date: localToday(),
  amount: "",
  drId: null,
  crId: null,
  drSearch: "",
  crSearch: "",
  drOpen: false,
  crOpen: false,
  notes: "",
});

export function extraChargeReducer(state: ExtraChargeForm, action: ExtraChargeAction): ExtraChargeForm {
  if (action.type === "reset") return emptyExtraChargeForm();
  const current = state[action.field];
  const next =
    typeof action.value === "function"
      ? (action.value as (previous: typeof current) => typeof current)(current)
      : action.value;
  return Object.is(current, next) ? state : { ...state, [action.field]: next };
}

type ToastFn = ReturnType<typeof useToast>["toast"];

function useExtraChargeForm() {
  const [form, dispatch] = useReducer(extraChargeReducer, undefined, emptyExtraChargeForm);
  const setField = useCallback(
    <K extends keyof ExtraChargeForm>(field: K) =>
      (value: SetStateAction<ExtraChargeForm[K]>) =>
        dispatch({ type: "set", field, value } as ExtraChargeAction),
    []
  );
  const setters = useMemo(
    () => ({
      setEcDate: setField("date"),
      setEcAmount: setField("amount"),
      setEcDrId: setField("drId"),
      setEcCrId: setField("crId"),
      setEcDrSearch: setField("drSearch"),
      setEcCrSearch: setField("crSearch"),
      setEcDrOpen: setField("drOpen"),
      setEcCrOpen: setField("crOpen"),
      setEcNotes: setField("notes"),
    }),
    [setField]
  );
  return { form, dispatch, setters };
}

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

/** Close the debit/credit account dropdowns on a click outside them. */
function useCloseAccountPickersOnOutsideClick(
  ecDrRef: RefObject<HTMLDivElement | null>,
  ecCrRef: RefObject<HTMLDivElement | null>,
  setEcDrOpen: (open: boolean) => void,
  setEcCrOpen: (open: boolean) => void
) {
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ecDrRef.current && !ecDrRef.current.contains(e.target as Node)) setEcDrOpen(false);
      if (ecCrRef.current && !ecCrRef.current.contains(e.target as Node)) setEcCrOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [ecDrRef, ecCrRef, setEcDrOpen, setEcCrOpen]);
}

export function useInsuranceExtraCharges(recordChanges: ExistingRecordChangeAccess, toast: ToastFn) {
  const [showExtraCharges, setShowExtraCharges] = useState(false);
  const { form, dispatch, setters } = useExtraChargeForm();
  const ecDrRef = useRef<HTMLDivElement>(null);
  const ecCrRef = useRef<HTMLDivElement>(null);
  // Reuse the request ID when retrying an unchanged form after a network error.
  const extraChargeRequestRef = useRef<{ fingerprint: string; id: string } | null>(null);
  const { ledgerAccounts, insuranceExpenseAccount, insExpenseBalance } = useInsuranceLedgerAccounts();

  const extraChargesMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const amt = parseFloat(form.amount);
      if (!form.drId || !form.crId || isNaN(amt) || amt <= 0)
        throw new Error("Fill in all fields with a valid amount.");
      if (form.drId === form.crId) throw new Error("Debit and credit accounts must be different.");
      const fingerprint = JSON.stringify([form.date, amt.toFixed(2), form.drId, form.crId, form.notes]);
      if (extraChargeRequestRef.current?.fingerprint !== fingerprint) {
        extraChargeRequestRef.current = { fingerprint, id: crypto.randomUUID() };
      }
      return apiRequest("POST", "/api/insurance/extra-charges", {
        voucherDate: form.date,
        amount: amt.toFixed(2),
        debitAccountId: form.drId,
        creditAccountId: form.crId,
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
      dispatch({ type: "reset" });
      toast({ title: "Extra charge posted", description: "Voucher created and visible in Daybook & Accounts." });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  useCloseAccountPickersOnOutsideClick(ecDrRef, ecCrRef, setters.setEcDrOpen, setters.setEcCrOpen);

  return {
    showExtraCharges,
    setShowExtraCharges,
    ecDate: form.date,
    ecAmount: form.amount,
    ecDrId: form.drId,
    ecCrId: form.crId,
    ecDrSearch: form.drSearch,
    ecCrSearch: form.crSearch,
    ecDrOpen: form.drOpen,
    ecCrOpen: form.crOpen,
    ecNotes: form.notes,
    ...setters,
    ecDrRef,
    ecCrRef,
    ledgerAccounts,
    insuranceExpenseAccount,
    insExpenseBalance,
    extraChargesMutation,
  };
}
