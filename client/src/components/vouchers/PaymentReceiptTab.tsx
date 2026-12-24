import { Card } from "@/components/ui/card";
import { Form } from "@/components/ui/form";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import AccountSidebar from "@/components/AccountSidebar";
import { PayFromAccountSheet } from "@/components/vouchers/PayFromAccountSheet";
import { usePaymentReceiptTabModel, type PaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import { PaymentReceiptTabFields } from "./PaymentReceiptTabFields";
import { PaymentReceiptHero, type PaymentReceiptTabProps } from "./PaymentReceiptHero";
export type { PaymentReceiptTabProps } from "./PaymentReceiptHero";
import { PaymentReceiptActionBar } from "./PaymentReceiptActionBar";
import { submitWithoutBlankEntries } from "./submitWithoutBlankEntries";
import { voidAsync } from "@/lib/voidAsync";

/** The account list as a drawer on phones, for the entry rows. */
function AccountsDrawer({ m }: { m: PaymentReceiptTabModel }) {
  return (
    <Sheet open={m.sheetOpen} onOpenChange={m.setSheetOpen}>
      <SheetContent side="right" className="w-full sm:max-w-sm p-0 flex flex-col" data-testid="sheet-accounts-drawer">
        <SheetHeader className="p-4 border-b shrink-0">
          <SheetTitle className="text-base">
            {m.activeTargetLabel ? `Accounts — ${m.activeTargetLabel}` : "Select Account"}
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-hidden">
          <AccountSidebar {...m.sidebarProps} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function PaymentReceiptTab({
  form,
  fieldArray,
  entries,
  total,
  paymentAccountId,
  paymentAccountType,
  paymentAccountName,
  accountBalance,
  accountCurrencyBalances,
  allAccounts,
  payFromAccounts,
  sidebarAccounts,
  filteredSidebarAccounts,
  sidebarSearchValue,
  setSidebarSearchValue,
  sidebarHighlightedIndex,
  setSidebarHighlightedIndex,
  selectedAccountId,
  selectedAccountType,
  handleSidebarAccountSelect,
  handleAmountCommit,
  handlePrint,
  handleExportVoucher,
  onSubmit,
  activeTab,
  activeRowIndex,
  setActiveRowIndex,
  onCreateAccount,
  isFactoryCompany = false,
  onAutoCreateAccount,
  isAutoCreating = false,
  isEditMode = false,
  originalTotal = 0,
  isPending = false,
  fxWallet,
  fxWalletsLoading = false,
  fxPaymentRate = "",
  onFxPaymentRateChange,
  fxPayoutCurrency = "USD",
  fxSupplierEurBalance = null,
  fxSupplierEurBasis = null,
  fxSupplierBalanceLoading = false,
  onFxPayoutCurrencyChange,
  voucherNumber,
  onAccountPickerOpen,
  onAccountSearchChange,
  effectiveDate,
  onEffectiveDateChange,
  money,
}: PaymentReceiptTabProps) {
  const m = usePaymentReceiptTabModel({
    form,
    entries,
    total,
    paymentAccountId,
    paymentAccountType,
    accountBalance,
    allAccounts,
    payFromAccounts,
    sidebarAccounts,
    filteredSidebarAccounts,
    sidebarSearchValue,
    setSidebarSearchValue,
    sidebarHighlightedIndex,
    setSidebarHighlightedIndex,
    selectedAccountId,
    selectedAccountType,
    handleSidebarAccountSelect,
    handleExportVoucher,
    activeTab,
    activeRowIndex,
    onCreateAccount,
    isFactoryCompany,
    onAutoCreateAccount,
    isAutoCreating,
    isEditMode,
    originalTotal,
    fxWallet,
    fxWalletsLoading,
    fxPaymentRate,
    fxPayoutCurrency,
    fxSupplierEurBalance,
    fxSupplierEurBasis,
    fxSupplierBalanceLoading,
    effectiveDate,
    money,
  });

  return (
    // Three columns (type nav, form, account picker) only from xl: at lg with the sidebar pinned the
    // form had ~450px and its labels wrapped letter by letter.
    <div className="flex flex-col xl:flex-row gap-4">
      {/* ── Left column: form ── */}
      <div className="flex-1 min-w-0">
        <Card className="voucher-form-card">
          <Form {...form}>
            <form onSubmit={voidAsync(submitWithoutBlankEntries(form, onSubmit))} className="flex flex-col" noValidate>
              {/* ── Compact header strip ── */}
              <PaymentReceiptHero
                m={m}
                isEditMode={isEditMode}
                voucherNumber={voucherNumber}
                form={form}
                onEffectiveDateChange={onEffectiveDateChange}
                effectiveDate={effectiveDate}
              />
              {/* ── Form fields ── */}
              <PaymentReceiptTabFields
                m={m}
                paymentAccountId={paymentAccountId}
                paymentAccountName={paymentAccountName}
                accountBalance={accountBalance}
                total={total}
                accountCurrencyBalances={accountCurrencyBalances}
                fxWallet={fxWallet}
                form={form}
                onAccountPickerOpen={onAccountPickerOpen}
                paymentAccountType={paymentAccountType}
                payFromAccounts={payFromAccounts}
                allAccounts={allAccounts}
                onAccountSearchChange={onAccountSearchChange}
                entries={entries}
                fxPayoutCurrency={fxPayoutCurrency}
                fxPaymentRate={fxPaymentRate}
                fxSupplierEurBalance={fxSupplierEurBalance}
                fxSupplierEurBasis={fxSupplierEurBasis}
                fxSupplierBalanceLoading={fxSupplierBalanceLoading}
                onFxPaymentRateChange={onFxPaymentRateChange}
                onFxPayoutCurrencyChange={onFxPayoutCurrencyChange}
                fxWalletsLoading={fxWalletsLoading}
                fieldArray={fieldArray}
                activeTab={activeTab}
                handleAmountCommit={handleAmountCommit}
                activeRowIndex={activeRowIndex}
                filteredSidebarAccounts={filteredSidebarAccounts}
                sidebarHighlightedIndex={sidebarHighlightedIndex}
                setSidebarHighlightedIndex={setSidebarHighlightedIndex}
                setSidebarSearchValue={setSidebarSearchValue}
                sidebarAccounts={sidebarAccounts}
                setActiveRowIndex={setActiveRowIndex}
                isFactoryCompany={isFactoryCompany}
                onAutoCreateAccount={onAutoCreateAccount}
                isAutoCreating={isAutoCreating}
              />
              {/* ── Action bar — the total stays with Save, pinned to the bottom of the card ── */}
              <PaymentReceiptActionBar
                isEditMode={isEditMode}
                isPending={isPending}
                m={m}
                total={total}
                form={form}
                handlePrint={handlePrint}
                handleExportVoucher={handleExportVoucher}
              />
            </form>
          </Form>
        </Card>
      </div>
      {/* ── Right column: Account Sidebar — hidden on mobile, visible on sm+ ── */}
      <div
        className="hidden sm:block w-full xl:w-[40%] xl:sticky xl:top-4 h-fit"
        style={{ maxHeight: "calc(100dvh - 2rem)" }}
      >
        <AccountSidebar {...m.sidebarProps} />
      </div>
      <AccountsDrawer m={m} />
      {/* ── Mobile Pay From / Receive Into Sheet ── */}
      <PayFromAccountSheet
        open={m.payFromSheetOpen}
        onOpenChange={(isOpen) => {
          m.setPayFromSheetOpen(isOpen);
          if (!isOpen) m.setPayFromSearch("");
        }}
        accountLabel={m.accountLabel}
        payFromSearch={m.payFromSearch}
        setPayFromSearch={m.setPayFromSearch}
        sidebarAccounts={sidebarAccounts}
        payFromKeys={m.payFromKeys}
        paymentAccountId={paymentAccountId}
        paymentAccountType={paymentAccountType}
        formatAmount={m.formatAmount}
        onSelect={(account) => {
          form.setValue("paymentAccountType", account.type);
          form.setValue("paymentAccountId", account.id);
          form.setValue("paymentAccountName", account.name);
          m.setEditingSource(false);
          m.setPayFromTouched(true);
          m.setPayFromSheetOpen(false);
        }}
      />
    </div>
  );
}
