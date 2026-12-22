/**
 * PaymentForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { API } from "@/lib/api/endpoints";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type { CashAccount, Contract, LedgerRow } from "../types";
import { CURRENCIES, MONTH_NAMES, buildPaymentAllocations, fmtMoneyCurrency } from "../utils";
import { AccountSearchSelect } from "./AccountSearchSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PaymentFormProps = {
  contract: Contract;
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  unitId: number;
  ledger?: LedgerRow[];
};
export type PaymentFormValues = {
  cashAccountId: string;
  currency: string;
  amount: string;
  paymentDate: string;
  notes: string;
  exchangeRate: string;
};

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
export function AllocationSplit({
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

export function RentalPaymentFields({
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
