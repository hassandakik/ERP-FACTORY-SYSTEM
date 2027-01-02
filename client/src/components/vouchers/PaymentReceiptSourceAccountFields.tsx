// Extracted from ./PaymentReceiptTabFields.tsx
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { AccountAutocomplete } from "@/components/AccountAutocomplete";
import { VoucherSourceCard } from "@/components/vouchers/VoucherSourceCard";
import { FxWalletSourceCard } from "@/components/vouchers/FxWalletPayment";
import type { PaymentReceiptTabValues } from "./paymentReceiptTabValues";
import type { PaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import { activationProps } from "@/lib/keyboardActivation";

export function PaymentReceiptSourceAccountFields({
  m,
  tab,
}: {
  m: PaymentReceiptTabModel;
  tab: PaymentReceiptTabValues;
}) {
  const {
    paymentAccountId,
    paymentAccountName,
    accountBalance,
    total,
    accountCurrencyBalances,
    fxWallet,
    form,
    onAccountPickerOpen,
    paymentAccountType,
    payFromAccounts,
    allAccounts,
    onAccountSearchChange,
  } = tab;
  return (
    <div className="grid gap-3">
      {/* Selected-account summary card — the picker collapses into this */}
      {paymentAccountId > 0 && !m.editingSource && !m.isFxPayment && (
        <VoucherSourceCard
          label={m.accountLabel}
          accountName={paymentAccountName}
          accentHsl={m.accentHsl}
          balance={accountBalance}
          projected={m.projected}
          total={tab.splitEnabled ? 0 : total}
          meterPct={m.meterPct}
          currencyBalances={accountCurrencyBalances}
          onChange={() => m.setEditingSource(true)}
        />
      )}

      {m.isFxPayment && fxWallet && paymentAccountId > 0 && !m.editingSource && (
        <FxWalletSourceCard
          accountName={paymentAccountName}
          eurAvailable={fxWallet.state.eur}
          onChange={() => m.setEditingSource(true)}
        />
      )}

      {/* Account picker — shown until an account is chosen, or on "Change" */}
      <FormField
        control={form.control}
        name="paymentAccountId"
        render={() => (
          <FormItem
            className={cn("min-w-0", paymentAccountId > 0 && !m.editingSource && "hidden")}
            data-testid="field-source-picker"
          >
            <FormLabel>{m.accountLabel}</FormLabel>
            <FormControl>
              <div className="w-full min-w-0">
                {/* Mobile: tappable card → opens Pay From sheet */}
                <div
                  className="sm:hidden w-full rounded-md border bg-card px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover-elevate active-elevate-2 min-h-9"
                  {...activationProps(() => {
                    m.setPayFromSheetOpen(true);
                  })}
                  data-testid={`${m.accountTestId}-mobile-card`}
                >
                  <span
                    className={cn("text-sm truncate", paymentAccountId > 0 ? "font-medium" : "text-muted-foreground")}
                  >
                    {paymentAccountId > 0 ? paymentAccountName : m.accountPlaceholder}
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
                </div>
                {/* Desktop: AccountAutocomplete */}
                <div
                  className="hidden sm:block w-full min-w-0"
                  onFocus={() => {
                    m.setPayFromActive(true);
                    onAccountPickerOpen?.();
                  }}
                  onBlur={() => m.setPayFromTouched(true)}
                >
                  <AccountAutocomplete
                    value={
                      paymentAccountId > 0
                        ? { type: paymentAccountType, id: paymentAccountId, name: paymentAccountName }
                        : null
                    }
                    onChange={(type, id, name) => {
                      form.setValue("paymentAccountType", type);
                      form.setValue("paymentAccountId", id);
                      form.setValue("paymentAccountName", name);
                      m.setEditingSource(false);
                    }}
                    allAccounts={payFromAccounts ?? allAccounts}
                    rowIndex={-1}
                    placeholder={m.accountPlaceholder}
                    testId={m.accountTestId}
                    onSearchChange={onAccountSearchChange}
                  />
                </div>
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
