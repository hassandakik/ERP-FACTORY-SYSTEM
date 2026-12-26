import type { Dispatch, SetStateAction } from "react";
import { monthShortName } from "@/lib/format/dates";
/**
 * PaymentForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { LabelledInput, LabelledNumericInput, LabelledTextarea } from "@/components/ui/labelled-input";
import { API } from "@/lib/api/endpoints";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { CashAccount, Contract, LedgerRow } from "../types";
import { CURRENCIES, buildPaymentAllocations, fmtMoneyCurrency } from "../utils";
import { AccountSearchSelect } from "./AccountSearchSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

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
      aria-label={propertyRentalText("property-rental.currency")}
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
  const { tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="rounded-md border border-primary/30 bg-primary/5 p-3 space-y-1.5">
      <p className="text-xs font-semibold text-primary">
        {tNode("property-rental.paymentWillBeSplit", { count: allocations.length })}
      </p>
      <div className="space-y-1">
        {allocations.map((a, i) => (
          <div key={i} className="flex items-center justify-between text-xs text-primary">
            <span>
              {monthShortName(a.month)} {a.year}
            </span>
            <span className="font-medium">{fmtMoneyCurrency(a.chunk, currency)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Day the payment was made. */
function PaymentDateField({
  form,
  setForm,
  testIdPrefix,
}: {
  form: PaymentFormValues;
  setForm: Dispatch<SetStateAction<PaymentFormValues>>;
  testIdPrefix: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <LabelledInput
      label={t("property-rental.paymentDate")}
      wrapperClassName=""
      type="date"
      value={form.paymentDate}
      onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))}
      data-testid={`input-${testIdPrefix}-payment-date`}
    />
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
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <AccountSearchSelect
          label={
            apiBase === API.properties.rental.path
              ? t("property-rental.receivedIntoPropertiesAccount")
              : outgoing
                ? t("property-rental.payFrom")
                : t("property-rental.account")
          }
          accounts={cashAccounts}
          value={form.cashAccountId}
          onChange={(v) => setForm((f) => ({ ...f, cashAccountId: v }))}
          placeholder={
            apiBase === API.properties.rental.path
              ? t("property-rental.selectAccount")
              : t("property-rental.chooseCashBankAccount")
          }
          testId={`select-${testIdPrefix}-cash-box`}
        />
      </div>
      <PaymentDateField form={form} setForm={setForm} testIdPrefix={testIdPrefix} />
      <RentalAmountFields
        form={form}
        setForm={setForm}
        testIdPrefix={testIdPrefix}
        outgoing={outgoing}
        contract={contract}
      />
      <LabelledTextarea
        label={t("property-rental.notes")}
        wrapperClassName="sm:col-span-2"
        rows={2}
        value={form.notes}
        onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
        data-testid={`input-${testIdPrefix}-payment-notes`}
      />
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
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <>
      <div>
        <Label>{t("property-rental.currency")}</Label>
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
      <LabelledNumericInput
        label={
          <>
            {outgoing ? t("property-rental.amountPaid") : t("property-rental.amountReceived")} ({form.currency})
          </>
        }
        wrapperClassName=""
        step={form.currency === "CFA" ? "1" : "0.01"}
        value={form.amount}
        onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
        data-testid={`input-${testIdPrefix}-payment-amount`}
      />
      {form.currency !== "USD" && !outgoing && (
        <LabelledNumericInput
          label={<>{tNode("property-rental.exchangeRate1Usd", { currency: form.currency })}</>}
          wrapperClassName=""
          step="0.000001"
          min="0"
          value={form.exchangeRate}
          onChange={(e) => setForm((f) => ({ ...f, exchangeRate: e.target.value }))}
          data-testid={`input-${testIdPrefix}-exchange-rate`}
        />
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
  const { tNode } = useModuleTranslation(propertyRentalCatalog);
  if (form.paymentDate <= getAppDate()) return null;
  return (
    <div className="sm:col-span-2 flex items-center gap-3">
      <Switch
        id={`${testIdPrefix}-schedule-future`}
        checked={scheduleFuturePayment}
        onCheckedChange={setScheduleFuturePayment}
        data-testid={`switch-${testIdPrefix}-schedule-future`}
      />
      <label htmlFor={`${testIdPrefix}-schedule-future`} className="text-sm cursor-pointer select-none">
        {tNode("property-rental.scheduleFuturePayment", {
          span: (
            <span className="text-muted-foreground text-xs">
              {tNode("property-rental.holdAsScheduledUntil", { paymentDate: form.paymentDate })}
            </span>
          ),
        })}
      </label>
    </div>
  );
}
