// Extracted from ./PaymentReceiptTabFields.tsx
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { AccountAutocomplete } from "@/components/AccountAutocomplete";
import { VoucherSourceCard } from "@/components/vouchers/VoucherSourceCard";
import { FxWalletSourceCard } from "@/components/vouchers/FxWalletPayment";
import type { PaymentReceiptTabProps } from "./PaymentReceiptTab";
import type { PaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import type { FxWalletSummary } from "@/components/vouchers/FxWalletPayment";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

function PaymentReceiptRunningTotal({ m, total }: { m: PaymentReceiptTabModel; total: number }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="voucher-total-card rounded-lg border bg-muted/20 px-4 py-3 flex flex-col justify-center">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {tNode("vouchers.totalLabel", { title: m.title.replace(" Voucher", "") })}
      </span>
      <span
        className={cn(
          "text-2xl font-bold font-mono tabular-nums leading-tight mt-0.5",
          total === 0 && "text-muted-foreground"
        )}
        style={total > 0 ? { color: m.accentColor } : undefined}
        data-testid="text-hero-total"
      >
        {total > 0 ? m.money.format(total) : "—"}
      </span>
      <span className="text-xs text-muted-foreground mt-0.5 tabular-nums">
        {m.validEntryCount} {m.validEntryCount === 1 ? t("vouchers.line") : t("vouchers.linesLabel")}
      </span>
    </div>
  );
}

export function PaymentReceiptSourceAccountFields({
  paymentAccountId,
  m,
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
}: {
  paymentAccountId: number;
  m: {
    m: PaymentReceiptTabModel;
    paymentAccountId: PaymentReceiptTabProps["paymentAccountId"];
    paymentAccountName: PaymentReceiptTabProps["paymentAccountName"];
    accountBalance: PaymentReceiptTabProps["accountBalance"];
    total: PaymentReceiptTabProps["total"];
    accountCurrencyBalances: PaymentReceiptTabProps["accountCurrencyBalances"];
    fxWallet: PaymentReceiptTabProps["fxWallet"];
    form: PaymentReceiptTabProps["form"];
    onAccountPickerOpen: PaymentReceiptTabProps["onAccountPickerOpen"];
    paymentAccountType: PaymentReceiptTabProps["paymentAccountType"];
    payFromAccounts: PaymentReceiptTabProps["payFromAccounts"];
    allAccounts: PaymentReceiptTabProps["allAccounts"];
    onAccountSearchChange: PaymentReceiptTabProps["onAccountSearchChange"];
    entries: PaymentReceiptTabProps["entries"];
    fxPayoutCurrency: Exclude<PaymentReceiptTabProps["fxPayoutCurrency"], undefined>;
    fxPaymentRate: Exclude<PaymentReceiptTabProps["fxPaymentRate"], undefined>;
    fxSupplierEurBalance: Exclude<PaymentReceiptTabProps["fxSupplierEurBalance"], undefined>;
    fxSupplierEurBasis: Exclude<PaymentReceiptTabProps["fxSupplierEurBasis"], undefined>;
    fxSupplierBalanceLoading: Exclude<PaymentReceiptTabProps["fxSupplierBalanceLoading"], undefined>;
    onFxPaymentRateChange: PaymentReceiptTabProps["onFxPaymentRateChange"];
    onFxPayoutCurrencyChange: PaymentReceiptTabProps["onFxPayoutCurrencyChange"];
    fxWalletsLoading: Exclude<PaymentReceiptTabProps["fxWalletsLoading"], undefined>;
    fieldArray: PaymentReceiptTabProps["fieldArray"];
    activeTab: PaymentReceiptTabProps["activeTab"];
    handleAmountCommit: PaymentReceiptTabProps["handleAmountCommit"];
    activeRowIndex: PaymentReceiptTabProps["activeRowIndex"];
    filteredSidebarAccounts: PaymentReceiptTabProps["filteredSidebarAccounts"];
    sidebarHighlightedIndex: PaymentReceiptTabProps["sidebarHighlightedIndex"];
    setSidebarHighlightedIndex: PaymentReceiptTabProps["setSidebarHighlightedIndex"];
    setSidebarSearchValue: PaymentReceiptTabProps["setSidebarSearchValue"];
    sidebarAccounts: PaymentReceiptTabProps["sidebarAccounts"];
    setActiveRowIndex: PaymentReceiptTabProps["setActiveRowIndex"];
    isFactoryCompany: Exclude<PaymentReceiptTabProps["isFactoryCompany"], undefined>;
    onAutoCreateAccount: PaymentReceiptTabProps["onAutoCreateAccount"];
    isAutoCreating: Exclude<PaymentReceiptTabProps["isAutoCreating"], undefined>;
  }["m"];
  paymentAccountName: string;
  accountBalance: number;
  total: number;
  accountCurrencyBalances: { currency: string; balance: number }[] | null | undefined;
  fxWallet: FxWalletSummary | undefined;
  form: {
    m: PaymentReceiptTabModel;
    paymentAccountId: PaymentReceiptTabProps["paymentAccountId"];
    paymentAccountName: PaymentReceiptTabProps["paymentAccountName"];
    accountBalance: PaymentReceiptTabProps["accountBalance"];
    total: PaymentReceiptTabProps["total"];
    accountCurrencyBalances: PaymentReceiptTabProps["accountCurrencyBalances"];
    fxWallet: PaymentReceiptTabProps["fxWallet"];
    form: PaymentReceiptTabProps["form"];
    onAccountPickerOpen: PaymentReceiptTabProps["onAccountPickerOpen"];
    paymentAccountType: PaymentReceiptTabProps["paymentAccountType"];
    payFromAccounts: PaymentReceiptTabProps["payFromAccounts"];
    allAccounts: PaymentReceiptTabProps["allAccounts"];
    onAccountSearchChange: PaymentReceiptTabProps["onAccountSearchChange"];
    entries: PaymentReceiptTabProps["entries"];
    fxPayoutCurrency: Exclude<PaymentReceiptTabProps["fxPayoutCurrency"], undefined>;
    fxPaymentRate: Exclude<PaymentReceiptTabProps["fxPaymentRate"], undefined>;
    fxSupplierEurBalance: Exclude<PaymentReceiptTabProps["fxSupplierEurBalance"], undefined>;
    fxSupplierEurBasis: Exclude<PaymentReceiptTabProps["fxSupplierEurBasis"], undefined>;
    fxSupplierBalanceLoading: Exclude<PaymentReceiptTabProps["fxSupplierBalanceLoading"], undefined>;
    onFxPaymentRateChange: PaymentReceiptTabProps["onFxPaymentRateChange"];
    onFxPayoutCurrencyChange: PaymentReceiptTabProps["onFxPayoutCurrencyChange"];
    fxWalletsLoading: Exclude<PaymentReceiptTabProps["fxWalletsLoading"], undefined>;
    fieldArray: PaymentReceiptTabProps["fieldArray"];
    activeTab: PaymentReceiptTabProps["activeTab"];
    handleAmountCommit: PaymentReceiptTabProps["handleAmountCommit"];
    activeRowIndex: PaymentReceiptTabProps["activeRowIndex"];
    filteredSidebarAccounts: PaymentReceiptTabProps["filteredSidebarAccounts"];
    sidebarHighlightedIndex: PaymentReceiptTabProps["sidebarHighlightedIndex"];
    setSidebarHighlightedIndex: PaymentReceiptTabProps["setSidebarHighlightedIndex"];
    setSidebarSearchValue: PaymentReceiptTabProps["setSidebarSearchValue"];
    sidebarAccounts: PaymentReceiptTabProps["sidebarAccounts"];
    setActiveRowIndex: PaymentReceiptTabProps["setActiveRowIndex"];
    isFactoryCompany: Exclude<PaymentReceiptTabProps["isFactoryCompany"], undefined>;
    onAutoCreateAccount: PaymentReceiptTabProps["onAutoCreateAccount"];
    isAutoCreating: Exclude<PaymentReceiptTabProps["isAutoCreating"], undefined>;
  }["form"];
  onAccountPickerOpen: (() => void) | undefined;
  paymentAccountType: string;
  payFromAccounts: CombinedAccount[] | undefined;
  allAccounts: CombinedAccount[];
  onAccountSearchChange: ((term: string) => void) | undefined;
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_minmax(170px,210px)]">
      {/* Selected-account summary card — the picker collapses into this */}
      {paymentAccountId > 0 && !m.editingSource && !m.isFxPayment && (
        <VoucherSourceCard
          label={m.accountLabel}
          accountName={paymentAccountName}
          accentColor={m.accentColor}
          balance={accountBalance}
          projected={m.projected}
          total={total}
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
                    m.setPayFromSearch("");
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
      {/* Running total — stated up front, not discovered at the bottom */}
      <PaymentReceiptRunningTotal m={m} total={total} />
    </div>
  );
}
