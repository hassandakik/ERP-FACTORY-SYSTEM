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
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import type { CashAccount, Contract } from "../types";
import { buildPaymentAllocations } from "../utils";
import { useApiBase } from "../shared";
import { useRentalPaymentAccounts } from "@/hooks/rental/useRentalUnits";
import {
  type PaymentFormProps,
  type PaymentFormValues,
  AllocationSplit,
  RentalPaymentFields,
} from "./RentalPaymentFields";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

function queueableLease(
  apiBase: string,
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  contract: Contract
) {
  return (
    apiBase === API.properties.rental.path &&
    selectedCompany?.companyType === "properties" &&
    selectedCompany.id === contract.companyId &&
    contract.offlineReceiptFingerprint &&
    contract.currency === "USD" &&
    contract.status === "ACTIVE" &&
    !contract.isInternal &&
    !contract.linkedCompanyId
  );
}

/** Only an ordinary USD Properties warehouse lease paid into its rent cashbox may be queued offline. */
function canQueueRentReceipt(input: {
  apiBase: string;
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"];
  contract: Contract;
  form: Pick<PaymentFormValues, "cashAccountId" | "currency">;
  scheduleFuturePayment: boolean;
  cashAccounts: readonly CashAccount[];
}) {
  const { apiBase, selectedCompany, contract, form, scheduleFuturePayment, cashAccounts } = input;
  return Boolean(
    queueableLease(apiBase, selectedCompany, contract) &&
    form.currency === "USD" &&
    !scheduleFuturePayment &&
    form.cashAccountId &&
    cashAccounts.some((a) => String(a.id) === form.cashAccountId && a.code === "PROP-RENT-CASH")
  );
}

function paymentSavedToast(scheduled: boolean | undefined, form: { amount: string; paymentDate: string }) {
  return scheduled
    ? {
        title: propertyRentalText("property-rental.paymentScheduled"),
        description: propertyRentalText("property-rental.scheduledForItWill", {
          amount: String(parseFloat(form.amount).toFixed(2)),
          paymentDate: String(form.paymentDate),
        }),
      }
    : { title: propertyRentalText("property-rental.paymentRecorded") };
}

export function PaymentForm({
  contract,
  cashAccounts: fallbackAccounts,
  testIdPrefix,
  unitId,
  ledger,
}: PaymentFormProps) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const { selectedCompany } = useCompany();
  const { isOnline } = useConnectivity();
  const offline = OFFLINE_MODE_ENABLED && !isOnline;
  const cashAccounts = useRentalPaymentAccounts(apiBase, fallbackAccounts);
  const { toast } = useToast();
  const [form, setForm] = useState<PaymentFormValues>({
    cashAccountId: "" as string,
    amount: "",
    paymentDate: getAppDate(),
    notes: "",
    currency: contract.currency || "USD",
    exchangeRate: "1",
  });
  const { outgoing, usesRecordedRate } = shopPaymentState(testIdPrefix, form.currency);
  const [scheduleFuturePayment, setScheduleFuturePayment] = useState(false);
  // Use the new zero-opening Properties cashbox by default; manual selections win.
  const defaultCashboxId =
    apiBase === API.properties.rental.path ? cashAccounts.find((a) => a.code === "PROP-RENT-CASH")?.id : undefined;
  useEffect(() => {
    if (defaultCashboxId) {
      setForm((old) => (old.cashAccountId ? old : { ...old, cashAccountId: String(defaultCashboxId) }));
    }
  }, [defaultCashboxId]);
  // Keep the same request ID for a retry of unchanged form data (for example
  // after a lost HTTP response). A changed form produces a new request ID.
  const paymentRequest = useRef<{ fingerprint: string; id: string; onlineAttempted: boolean } | null>(null);
  const canQueue = canQueueRentReceipt({
    apiBase,
    selectedCompany,
    contract,
    form,
    scheduleFuturePayment,
    cashAccounts,
  });

  const pay = useMutation({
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
          throw new Error(propertyRentalText("property-rental.aLivePaymentWas"));
        if (!canQueue || !contract.companyId || !contract.offlineReceiptFingerprint) {
          throw new Error(propertyRentalText("property-rental.prepareThisOrdinaryProperties"));
        }
        paymentRequest.current = { fingerprint, id, onlineAttempted: false };
        return captureOfflineWriteForSignedInUser(
          queryClient.getQueryData([API.auth.me.path]),
          "POST",
          API.offlineQueue.propertiesRentReceipt.path,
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
      toast(paymentSavedToast(data?.scheduled, form));
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units", unitId, "detail"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments/scheduled"] });
      await queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
      setForm((f) => ({ ...f, amount: "", notes: "" }));
    },
    onError: (e: ClientErrorLike) => {
      if ((e as { name?: string }).name === "OfflineQueued") {
        paymentRequest.current = null;
        setForm((f) => ({ ...f, amount: "", notes: "" }));
        return;
      }
      if (e._handledGlobally) return;
      toast({ title: t("property-rental.saveFailed"), description: e.message, variant: "destructive" });
    },
  });

  const allocations = useMemo(() => {
    const total = parseFloat(form.amount);
    const monthly = parseFloat(contract.rentalAmount);
    if (!total || !monthly || total <= 0) return [];
    return buildPaymentAllocations(total, monthly, form.paymentDate, ledger, contract.startDate);
  }, [form.amount, form.paymentDate, contract.rentalAmount, contract.startDate, ledger]);

  const isMultiMonth = allocations.length > 1;

  return (
    <div className="space-y-3 pt-3">
      <RentalPaymentFields
        apiBase={apiBase}
        outgoing={outgoing}
        cashAccounts={cashAccounts}
        form={form}
        setForm={setForm}
        testIdPrefix={testIdPrefix}
        contract={contract}
        scheduleFuturePayment={scheduleFuturePayment}
        setScheduleFuturePayment={setScheduleFuturePayment}
      />

      {isMultiMonth && <AllocationSplit allocations={allocations} currency={form.currency} />}

      {outgoing && (
        <p className="text-sm text-muted-foreground">
          {tNode("property-rental.postingThisPaymentCredits", {
            usesRecordedRate: usesRecordedRate && ` ${t("property-rental.theErpUsesThe")}`,
          })}
        </p>
      )}
      {!form.cashAccountId && (
        <p className="text-xs text-warning-soft-foreground">
          {apiBase === API.properties.rental.path
            ? t("property-rental.selectAPropertiesAccount")
            : t("property-rental.selectACashBank")}
        </p>
      )}
      {offline && (
        <p role="status" className="text-sm text-muted-foreground">
          {canQueue ? t("property-rental.saveAPendingRent") : t("property-rental.thisRentalPaymentNeeds")}
        </p>
      )}
      <DialogFooter>
        <Button
          onClick={() => pay.mutate()}
          disabled={!form.amount || !form.cashAccountId || pay.isPending || (offline && !canQueue)}
          data-testid={`button-${testIdPrefix}-confirm-payment`}
        >
          {paymentButtonLabel(pay.isPending, offline, outgoing, scheduleFuturePayment)}
        </Button>
      </DialogFooter>
    </div>
  );
}

function paymentButtonLabel(pending: boolean, offline: boolean, outgoing: boolean, scheduled: boolean) {
  if (pending) return propertyRentalText("property-rental.recording");
  if (offline) return propertyRentalText("property-rental.savePendingReceipt");
  if (!outgoing) return propertyRentalText("property-rental.confirmPayment");
  return scheduled
    ? propertyRentalText("property-rental.scheduleRentPayment")
    : propertyRentalText("property-rental.recordRentPaid");
}
