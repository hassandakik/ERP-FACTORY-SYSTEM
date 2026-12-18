import { shopPaymentState } from "./shopPayment";
import type { ClientErrorLike } from "@/lib/clientError";
/**
 * PaymentForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useState, useMemo, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { captureOfflineWriteForSignedInUser } from "@/lib/offline/browserCapture";
import { useCompany } from "@/contexts/CompanyContext";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { API } from "@/lib/api/endpoints";
import { useToast } from "@/hooks/use-toast";
import type { CashAccount, Contract, LedgerRow } from "../types";
import { buildPaymentAllocations } from "../utils";
import { useApiBase } from "../shared";
import { useRentalPaymentAccounts } from "@/hooks/rental/useRentalUnits";

type PaymentOptions = {
  contract: Contract;
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  unitId: number;
  ledger?: LedgerRow[];
};
function usePaymentFields({ contract, cashAccounts: fallbackAccounts, testIdPrefix }: PaymentOptions) {
  const apiBase = useApiBase();
  const { selectedCompany } = useCompany();
  const { isOnline } = useConnectivity();
  const offline = OFFLINE_MODE_ENABLED && !isOnline;
  const cashAccounts = useRentalPaymentAccounts(apiBase, fallbackAccounts);
  const { toast } = useToast();
  const [form, setForm] = useState({
    cashAccountId: "" as string,
    amount: "",
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: "",
    currency: contract.currency || "USD",
    exchangeRate: "1",
  });
  const { outgoing, usesRecordedRate } = shopPaymentState(testIdPrefix, form.currency);
  const [scheduleFuturePayment, setScheduleFuturePayment] = useState(false);
  // Use the new zero-opening Properties cashbox by default; manual selections win.
  const defaultCashboxId = defaultRentCashbox(apiBase, cashAccounts);
  useEffect(() => {
    if (defaultCashboxId) {
      setForm((old) => (old.cashAccountId ? old : { ...old, cashAccountId: String(defaultCashboxId) }));
    }
  }, [defaultCashboxId]);
  // Keep the same request ID for a retry of unchanged form data (for example
  // after a lost HTTP response). A changed form produces a new request ID.
  const paymentRequest = useRef<{ fingerprint: string; id: string; onlineAttempted: boolean } | null>(null);
  const eligible = eligibleReceipt(contract);
  const canQueue = Boolean(
    apiBase === "/api/properties/rental" &&
    selectedCompany?.companyType === "properties" &&
    selectedCompany.id === contract.companyId &&
    eligible &&
    form.currency === "USD" &&
    !scheduleFuturePayment &&
    form.cashAccountId &&
    isRentCashbox(cashAccounts, form.cashAccountId)
  );

  return {
    apiBase,
    offline,
    cashAccounts,
    toast,
    form,
    setForm,
    outgoing,
    usesRecordedRate,
    scheduleFuturePayment,
    setScheduleFuturePayment,
    paymentRequest,
    canQueue,
  };
}
function usePaymentMutation(fields: ReturnType<typeof usePaymentFields>, options: PaymentOptions) {
  const { contract, unitId } = options;
  const { form, setForm, scheduleFuturePayment, apiBase, toast, paymentRequest, canQueue } = fields;
  return useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: () => {
      const payload = {
        contractId: contract.id,
        cashAccountId: form.cashAccountId ? parseInt(form.cashAccountId) : null,
        amount: form.amount,
        paymentDate: form.paymentDate,
        notes: form.notes,
        currency: form.currency,
        exchangeRate: form.exchangeRate,
        scheduleFuturePayment,
      };
      const fingerprint = JSON.stringify(payload);
      const id = paymentRequest.current?.fingerprint === fingerprint ? paymentRequest.current.id : crypto.randomUUID();
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
        if (paymentRequest.current?.onlineAttempted)
          throw new Error(
            "A live payment was already attempted. Reconnect and confirm the original request before saving another receipt."
          );
        if (!canQueue || !contract.companyId || !contract.offlineReceiptFingerprint) {
          throw new Error("Prepare this ordinary Properties warehouse lease and its rent cashbox online first.");
        }
        paymentRequest.current = { fingerprint, id, onlineAttempted: false };
        return captureOfflineWriteForSignedInUser(
          queryClient.getQueryData([API.auth.me.path]),
          "POST",
          "/api/offline/queue/properties-rent-receipt",
          {
            companyId: contract.companyId,
            contractId: contract.id,
            unitId,
            cashAccountId: Number(form.cashAccountId),
            amount: form.amount,
            paymentDate: form.paymentDate,
            currency: "USD",
            notes: form.notes,
            contractFingerprint: contract.offlineReceiptFingerprint,
            clientRequestId: id,
          }
        );
      }
      paymentRequest.current = { fingerprint, id, onlineAttempted: true };
      return apiRequest("POST", apiBase + "/payments", { ...payload, clientRequestId: id });
    },
    onSuccess: async (res) => {
      paymentRequest.current = null;
      const data = (await res.json()) as { scheduled?: boolean };
      if (data?.scheduled) {
        toast({
          title: "Payment scheduled",
          description: `${parseFloat(form.amount).toFixed(2)} scheduled for ${form.paymentDate}. It will be posted automatically on that date.`,
        });
      } else {
        toast({ title: "Payment recorded" });
      }
      await refreshPayments(apiBase, unitId);
      setForm((f) => ({ ...f, amount: "", notes: "" }));
    },
    onError: (e: ClientErrorLike) => {
      if ((e as { name?: string }).name === "OfflineQueued") {
        paymentRequest.current = null;
        setForm((f) => ({ ...f, amount: "", notes: "" }));
        return;
      }
      if (e._handledGlobally) return;
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    },
  });
}
export function useRentalPayment(options: PaymentOptions) {
  const { contract, ledger } = options;
  const fields = usePaymentFields(options);
  const {
    apiBase,
    offline,
    cashAccounts,
    form,
    setForm,
    outgoing,
    usesRecordedRate,
    scheduleFuturePayment,
    setScheduleFuturePayment,
    canQueue,
  } = fields;
  const pay = usePaymentMutation(fields, options);
  const allocations = useMemo(() => {
    const total = parseFloat(form.amount);
    const monthly = parseFloat(contract.rentalAmount);
    if (!total || !monthly || total <= 0) return [];
    return buildPaymentAllocations(total, monthly, form.paymentDate, ledger, contract.startDate);
  }, [form.amount, form.paymentDate, contract.rentalAmount, contract.startDate, ledger]);

  const isMultiMonth = allocations.length > 1;
  return {
    apiBase,
    offline,
    cashAccounts,
    form,
    setForm,
    outgoing,
    usesRecordedRate,
    scheduleFuturePayment,
    setScheduleFuturePayment,
    canQueue,
    pay,
    allocations,
    isMultiMonth,
  };
}

function eligibleReceipt(contract: Contract) {
  return !!(
    contract.offlineReceiptFingerprint &&
    contract.currency === "USD" &&
    contract.status === "ACTIVE" &&
    !contract.isInternal &&
    !contract.linkedCompanyId
  );
}
function isRentCashbox(accounts: CashAccount[], id: string) {
  return accounts.some((a) => String(a.id) === id && a.code === "PROP-RENT-CASH");
}
async function refreshPayments(apiBase: string, unitId: number) {
  void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
  void queryClient.invalidateQueries({ queryKey: [apiBase + "/units", unitId, "detail"] });
  void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments/scheduled"] });
  await queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
}

function defaultRentCashbox(apiBase: string, cashAccounts: CashAccount[]) {
  return apiBase === API.properties.rental.path ? cashAccounts.find((a) => a.code === "PROP-RENT-CASH")?.id : undefined;
}
