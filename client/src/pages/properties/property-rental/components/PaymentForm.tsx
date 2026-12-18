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
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import type { CashAccount, Contract, LedgerRow } from "../types";
import { CURRENCIES, MONTH_NAMES, buildPaymentAllocations, fmtMoneyCurrency } from "../utils";
import { useApiBase } from "../shared";
import { AccountSearchSelect } from "./AccountSearchSelect";
import { useRentalPaymentAccounts } from "@/hooks/rental/useRentalUnits";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type PaymentFormProps = {
  contract: Contract;
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  unitId: number;
  ledger?: LedgerRow[];
};
type PaymentFormValues = {
  cashAccountId: string;
  currency: string;
  amount: string;
  paymentDate: string;
  notes: string;
  exchangeRate: string;
};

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
        title: "Payment scheduled",
        description: `${parseFloat(form.amount).toFixed(2)} scheduled for ${form.paymentDate}. It will be posted automatically on that date.`,
      }
    : { title: "Payment recorded" };
}

export function PaymentForm({
  contract,
  cashAccounts: fallbackAccounts,
  testIdPrefix,
  unitId,
  ledger,
}: PaymentFormProps) {
  const apiBase = useApiBase();
  const { selectedCompany } = useCompany();
  const { isOnline } = useConnectivity();
  const offline = OFFLINE_MODE_ENABLED && !isOnline;
  const cashAccounts = useRentalPaymentAccounts(apiBase, fallbackAccounts);
  const { toast } = useToast();
  const [form, setForm] = useState<PaymentFormValues>({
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
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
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
          Posting this payment credits the selected cash or bank account. Do not enter rent already paid by voucher.
          {usesRecordedRate &&
            " The ERP uses the latest company rate on or before the payment date. A missing rate blocks posting."}
        </p>
      )}
      {!form.cashAccountId && (
        <p className="text-xs text-warning-soft-foreground">
          {apiBase === API.properties.rental.path
            ? "Select a Properties account. This receipt stays in Properties."
            : "Select a cash/bank account so this payment is posted to the Daybook."}
        </p>
      )}
      {offline && (
        <p role="status" className="text-sm text-muted-foreground">
          {canQueue
            ? "Save a pending rent receipt. The ledger and cashbox will update only after live verification."
            : "This rental payment needs a live connection."}
        </p>
      )}
      <DialogFooter>
        <Button
          onClick={() => pay.mutate()}
          disabled={!form.amount || !form.cashAccountId || pay.isPending || (offline && !canQueue)}
          data-testid={`button-${testIdPrefix}-confirm-payment`}
        >
          {pay.isPending
            ? "Recording…"
            : offline
              ? "Save pending receipt"
              : outgoing
                ? scheduleFuturePayment
                  ? "Schedule rent payment"
                  : "Record rent paid"
                : "Confirm Payment"}
        </Button>
      </DialogFooter>
    </div>
  );
}

function renderCurrency(testIdPrefix: string) {
  return (
    <SelectTrigger
      className="h-9 w-full text-sm"
      data-testid={`select-${testIdPrefix}-payment-currency`}
      aria-label="Currency"
    >
      <SelectValue />
    </SelectTrigger>
  );
}
function AllocationSplit({
  allocations,
  currency,
}: {
  allocations: ReturnType<typeof buildPaymentAllocations>;
  currency: string;
}) {
  return (
    <div className="rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-3 space-y-1.5">
      <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
        Payment will be split across {allocations.length} months
      </p>
      <div className="space-y-1">
        {allocations.map((a, i) => (
          <div key={i} className="flex items-center justify-between text-xs text-blue-800 dark:text-blue-200">
            <span>
              {MONTH_NAMES[a.month]} {a.year}
            </span>
            <span className="font-medium">{fmtMoneyCurrency(a.chunk, currency)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// TAB 2: MODIFY RENT
// ──────────────────────────────────────────────────────────

function RentalPaymentFields({
  apiBase,
  outgoing,
  cashAccounts,
  form,
  setForm,
  testIdPrefix,
  contract,
  scheduleFuturePayment,
  setScheduleFuturePayment,
}: {
  apiBase: string;
  outgoing: boolean;
  cashAccounts: CashAccount[];
  form: PaymentFormValues;
  setForm: React.Dispatch<React.SetStateAction<PaymentFormValues>>;
  testIdPrefix: string;
  contract: Contract;
  scheduleFuturePayment: boolean;
  setScheduleFuturePayment: (value: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <Label>
          {apiBase === API.properties.rental.path
            ? "Received into (Properties account)"
            : outgoing
              ? "Pay from"
              : "Account"}
        </Label>
        <AccountSearchSelect
          accounts={cashAccounts}
          value={form.cashAccountId}
          onChange={(v) => setForm((f) => ({ ...f, cashAccountId: v }))}
          placeholder={apiBase === API.properties.rental.path ? "Select account…" : "Choose cash/bank account…"}
          testId={`select-${testIdPrefix}-cash-box`}
        />
      </div>
      <div>
        <Label>Payment Date</Label>
        <Input
          type="date"
          value={form.paymentDate}
          onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))}
          data-testid={`input-${testIdPrefix}-payment-date`}
        />
      </div>
      <RentalAmountFields
        form={form}
        setForm={setForm}
        testIdPrefix={testIdPrefix}
        outgoing={outgoing}
        contract={contract}
      />
      <div className="sm:col-span-2">
        <Label>Notes</Label>
        <Textarea
          rows={2}
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          data-testid={`input-${testIdPrefix}-payment-notes`}
        />
      </div>
      <ScheduleRentalPayment
        form={form}
        scheduleFuturePayment={scheduleFuturePayment}
        setScheduleFuturePayment={setScheduleFuturePayment}
        testIdPrefix={testIdPrefix}
      />
    </div>
  );
}

function RentalAmountFields({
  form,
  setForm,
  testIdPrefix,
  outgoing,
  contract,
}: Pick<Parameters<typeof RentalPaymentFields>[0], "form" | "setForm" | "testIdPrefix" | "outgoing" | "contract">) {
  return (
    <>
      <div>
        <Label>Currency</Label>
        <Select
          value={form.currency}
          onValueChange={(v) =>
            setForm((f) => ({
              ...f,
              currency: v,
              exchangeRate: v === "USD" ? "1" : f.exchangeRate,
            }))
          }
        >
          {renderCurrency(testIdPrefix)}
          <SelectContent>
            {CURRENCIES.filter((c) => (contract.currency === "ZMW" ? c === "ZMW" : c !== "ZMW")).map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label>
          {outgoing ? "Amount Paid" : "Amount Received"} ({form.currency})
        </Label>
        <NumericInput
          step={form.currency === "CFA" ? "1" : "0.01"}
          value={form.amount}
          onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
          data-testid={`input-${testIdPrefix}-payment-amount`}
        />
      </div>
      {form.currency !== "USD" && !outgoing && (
        <div>
          <Label>Exchange Rate (1 USD = ? {form.currency})</Label>
          <NumericInput
            step="0.000001"
            min="0"
            value={form.exchangeRate}
            onChange={(e) => setForm((f) => ({ ...f, exchangeRate: e.target.value }))}
            data-testid={`input-${testIdPrefix}-exchange-rate`}
          />
        </div>
      )}
    </>
  );
}

function ScheduleRentalPayment({
  form,
  scheduleFuturePayment,
  setScheduleFuturePayment,
  testIdPrefix,
}: Pick<
  Parameters<typeof RentalPaymentFields>[0],
  "form" | "scheduleFuturePayment" | "setScheduleFuturePayment" | "testIdPrefix"
>) {
  if (form.paymentDate <= new Date().toISOString().slice(0, 10)) return null;
  return (
    <div className="sm:col-span-2 flex items-center gap-3">
      <Switch
        id={`${testIdPrefix}-schedule-future`}
        checked={scheduleFuturePayment}
        onCheckedChange={setScheduleFuturePayment}
        data-testid={`switch-${testIdPrefix}-schedule-future`}
      />
      <label htmlFor={`${testIdPrefix}-schedule-future`} className="text-sm cursor-pointer select-none">
        Schedule future payment{" "}
        <span className="text-muted-foreground text-xs">(hold as SCHEDULED until {form.paymentDate})</span>
      </label>
    </div>
  );
}
