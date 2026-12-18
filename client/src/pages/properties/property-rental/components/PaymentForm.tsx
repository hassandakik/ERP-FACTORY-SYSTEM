/**
 * PaymentForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { API } from "@/lib/api/endpoints";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { CashAccount, Contract, LedgerRow } from "../types";
import { CURRENCIES, MONTH_NAMES, fmtMoneyCurrency } from "../utils";
import { AccountSearchSelect } from "./AccountSearchSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRentalPayment } from "./useRentalPayment";
export function PaymentForm({
  contract,
  cashAccounts: fallbackAccounts,
  testIdPrefix,
  unitId,
  ledger,
}: {
  contract: Contract;
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  unitId: number;
  ledger?: LedgerRow[];
}) {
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
    pay,
    allocations,
    isMultiMonth,
  } = useRentalPayment({ contract, cashAccounts: fallbackAccounts, testIdPrefix, unitId, ledger });
  const renderButton = () => <Button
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
        </Button>;
  const renderAccountSearchSelect = () => <div>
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
        </div>;
  return (
    <div className="space-y-3 pt-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {renderAccountSearchSelect()}
        <div>
          <Label>Payment Date</Label>
          <Input
            type="date"
            value={form.paymentDate}
            onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))}
            data-testid={`input-${testIdPrefix}-payment-date`}
          />
        </div>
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
        <div className="sm:col-span-2">
          <Label>Notes</Label>
          <Textarea
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            data-testid={`input-${testIdPrefix}-payment-notes`}
          />
        </div>
        {form.paymentDate > new Date().toISOString().slice(0, 10) && (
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
        )}
      </div>

      {isMultiMonth && (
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
                <span className="font-medium">{fmtMoneyCurrency(a.chunk, form.currency)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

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
        {renderButton()}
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
// ──────────────────────────────────────────────────────────
// TAB 2: MODIFY RENT
// ──────────────────────────────────────────────────────────
