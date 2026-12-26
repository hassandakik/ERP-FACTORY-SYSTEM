// Extracted from ./PaymentReceiptTab.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ChevronUp, AlertCircle } from "lucide-react";
import { VoucherEntriesTable } from "@/components/vouchers/VoucherEntriesTable";
import { FxWalletPaymentSection } from "@/components/vouchers/FxWalletPayment";
import type { PaymentReceiptTabValues } from "./paymentReceiptTabValues";
import type { PaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import { PaymentReceiptSourceAccountFields } from "./PaymentReceiptSourceAccountFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

function PaymentReceiptValidationMessages({ m }: { m: PaymentReceiptTabModel }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  if (!m.showValidation || !(m.missingAccount || m.missingEntries)) return null;
  return (
    <div className="flex flex-col gap-1" data-testid="voucher-validation">
      {m.missingAccount && (
        <div className="flex items-center gap-1.5 text-xs text-warning-soft-foreground">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{tNode("vouchers.accountRequired", { accountLabel: m.accountLabel })}</span>
        </div>
      )}
      {!m.missingAccount && m.missingEntries && (
        <div className="flex items-center gap-1.5 text-xs text-warning-soft-foreground">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{t("vouchers.addLeastOneEntry")}</span>
        </div>
      )}
    </div>
  );
}

export function PaymentReceiptTabFields({ m, tab }: { m: PaymentReceiptTabModel; tab: PaymentReceiptTabValues }) {
  const {
    total,
    fxWallet,
    form,
    entries,
    fxPayoutCurrency,
    fxPaymentRate,
    fxSupplierEurBalance,
    fxSupplierEurBasis,
    fxSupplierBalanceLoading,
    onFxPaymentRateChange,
    onFxPayoutCurrencyChange,
    fxWalletsLoading,
    fieldArray,
    activeTab,
    handleAmountCommit,
    activeRowIndex,
    filteredSidebarAccounts,
    sidebarHighlightedIndex,
    setSidebarHighlightedIndex,
    setSidebarSearchValue,
    sidebarAccounts,
    setActiveRowIndex,
    isFactoryCompany,
    onAutoCreateAccount,
    isAutoCreating,
  } = tab;
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="voucher-fields p-4 sm:p-5 space-y-6">
      {/* ── Source account + running total ── */}
      <PaymentReceiptSourceAccountFields m={m} tab={tab} />

      <FormField
        control={form.control}
        name="paymentAccountNarration"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{tNode("vouchers.narration", { accountLabel: m.accountLabel })}</FormLabel>
            <FormControl>
              <Input {...field} value={field.value ?? ""} placeholder={t("vouchers.optionalNarration")} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      {m.isFxPayment && fxWallet && (
        <FxWalletPaymentSection
          fxWallet={fxWallet}
          directEurPayment={m.directEurPayment}
          showPayoutToggle={entries[0]?.accountType === "factorySupplier"}
          fxPayoutCurrency={fxPayoutCurrency}
          fxPaymentRate={fxPaymentRate}
          fxRateValue={m.fxRateValue}
          fxEurRequired={m.fxEurRequired}
          fxSupplierEurBalance={fxSupplierEurBalance ?? null}
          fxSupplierEurBasis={fxSupplierEurBasis}
          fxSupplierBalanceLoading={fxSupplierBalanceLoading}
          fxUnsupportedEntries={m.fxUnsupportedEntries}
          total={total}
          onFxPaymentRateChange={onFxPaymentRateChange}
          onFxPayoutCurrencyChange={onFxPayoutCurrencyChange}
        />
      )}
      {m.isPayment && fxWalletsLoading && (
        <p className="text-xs text-muted-foreground">{t("vouchers.loadingFxWallet")}</p>
      )}
      {/* ── Entries table ── */}
      <VoucherEntriesTable
        money={m.money}
        form={form}
        fieldArray={fieldArray}
        entries={entries}
        total={total}
        mode={activeTab}
        onAmountCommit={handleAmountCommit}
        activeRow={activeRowIndex}
        filteredSidebarAccounts={filteredSidebarAccounts}
        sidebarHighlightedIndex={sidebarHighlightedIndex}
        setSidebarHighlightedIndex={setSidebarHighlightedIndex}
        setSidebarSearchValue={setSidebarSearchValue}
        handleSidebarAccountSelect={m.handleAccountSelect}
        sidebarAccounts={sidebarAccounts}
        onRowFocus={(rowIndex, fieldName) => {
          if (fieldName === "account") {
            m.setPayFromActive(false);
            setActiveRowIndex(rowIndex);
            const currentAccountName = entries[rowIndex]?.accountName || "";
            setSidebarSearchValue(currentAccountName);
          }
        }}
        onRowBlur={() => {
          // intentionally blank — amount commit clears active row
        }}
        isFactoryCompany={isFactoryCompany}
        onAutoCreateAccount={onAutoCreateAccount}
        isAutoCreating={isAutoCreating}
      />
      {/* ── Validation — held back until the form has been touched or submitted ── */}
      <PaymentReceiptValidationMessages m={m} />
      {/* ── Notes (collapsible) ── */}
      <Collapsible open={m.notesOpen} onOpenChange={m.setNotesOpen}>
        <div className="flex items-center justify-between gap-2">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="flex items-center gap-1.5 px-1 text-muted-foreground"
              data-testid="button-toggle-notes"
            >
              {m.notesOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span className="text-xs font-medium">{t("vouchers.notes")}</span>
            </Button>
          </CollapsibleTrigger>
          {!m.notesOpen && form.watch("notes") && (
            <span className="text-xs text-muted-foreground truncate max-w-xs italic">{form.watch("notes")}</span>
          )}
        </div>
        <AdditionalNotesSection form={form} />
      </Collapsible>
    </div>
  );
}

function AdditionalNotesSection({ form }: { form: PaymentReceiptTabValues["form"] }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <CollapsibleContent>
      <FormField
        control={form.control}
        name="notes"
        render={({ field }) => (
          <FormItem className="mt-2">
            <FormControl>
              <Textarea {...field} placeholder={t("vouchers.additionalNotes")} rows={3} data-testid="input-notes" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </CollapsibleContent>
  );
}
