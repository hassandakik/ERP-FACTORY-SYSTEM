import { FxWalletFundingPanel } from "./FxWalletFundingPanel";
// One panel for the Payment and Receipt tabs: the draft/rate bar and the shared
// Payment/Receipt form, fed from the editor's groups.
import { PaymentReceiptTab, type PaymentReceiptTabProps } from "@/components/vouchers/PaymentReceiptTab";
import { PaymentDraftAndRateBar } from "./PaymentDraftAndRateBar";
import type { PaymentReceiptEditor } from "./usePaymentReceiptEditor";

export type PaymentReceiptKind = "payment" | "receipt";

/** The form's props for one tab; only a payment pays from FX wallets. */
export function paymentReceiptTabProps(kind: PaymentReceiptKind, editor: PaymentReceiptEditor): PaymentReceiptTabProps {
  const { accounts, paymentAccount, picker } = editor;
  return {
    form: editor.form,
    fieldArray: editor.fieldArray,
    entries: editor.entries,
    total: editor.total,
    paymentAccountId: paymentAccount.id,
    paymentAccountType: paymentAccount.type,
    paymentAccountName: paymentAccount.name,
    accountBalance: paymentAccount.balance,
    accountCurrencyBalances: paymentAccount.currencyBalances,
    allAccounts: accounts.all,
    payFromAccounts: kind === "payment" ? accounts.paymentPayFrom : accounts.payFrom,
    sidebarAccounts: accounts.sidebar,
    filteredSidebarAccounts: accounts.filteredSidebar,
    sidebarSearchValue: picker.searchValue,
    setSidebarSearchValue: picker.setSearchValue,
    sidebarHighlightedIndex: picker.highlightedIndex,
    setSidebarHighlightedIndex: picker.setHighlightedIndex,
    selectedAccountId: picker.selectedAccountId,
    selectedAccountType: picker.selectedAccountType,
    handleSidebarAccountSelect: picker.selectAccount,
    handleAmountCommit: picker.commitAmount,
    handlePrint: editor.output.print,
    handleExportVoucher: editor.output.exportVoucher,
    onSubmit: editor.submit.onSubmit,
    activeTab: kind,
    activeRowIndex: picker.activeRowIndex,
    setActiveRowIndex: picker.setActiveRowIndex,
    onCreateAccount: () => editor.createAccount.open(kind, picker.activeRowIndex ?? undefined),
    onAutoCreateAccount: picker.autoCreateAccount,
    isAutoCreating: picker.isAutoCreating,
    originalTotal: editor.originalTotal,
    isPending: editor.submit.isPending,
    voucherNumber: editor.voucherNumber,
    onAccountPickerOpen: accounts.requestPickers,
    onAccountSearchChange: accounts.setLiveSearch,
    effectiveDate: editor.rate.effectiveDate,
    onEffectiveDateChange: editor.rate.setEffectiveDate,
    ...(kind === "payment" ? editor.fx : {}),
  };
}

export function PaymentReceiptVoucherPanel({
  kind,
  editor,
  isEditMode,
  isFactoryCompany,
}: {
  kind: PaymentReceiptKind;
  editor: PaymentReceiptEditor;
  isEditMode: boolean;
  isFactoryCompany: boolean;
}) {
  const { rate } = editor;
  // A payment shows the currency it posts in (a historical voucher keeps its own).
  const barCurrency = kind === "payment" ? rate.postingCurrency : rate.selectedCurrency;
  const barRate = kind === "payment" && rate.postingCurrency === "ZMW" ? rate.postingRate : rate.transactionRate;
  return (
    <div className="space-y-4">
      {editor.intercompanyDetails}
      {kind === "payment" && isFactoryCompany && <FxWalletFundingPanel accounts={editor.accounts.all} editId={editor.editVoucherId} requestPickers={editor.accounts.requestPickers} />}
      <PaymentDraftAndRateBar
        draftAge={editor.draft.age}
        draftLabel={kind === "payment" ? "Unsaved payment draft found" : "Unsaved receipt draft found"}
        onRestoreDraft={editor.draft.restore}
        onDiscardDraft={editor.draft.discard}
        selectedCurrency={barCurrency}
        transactionRate={barRate}
        setTransactionRate={rate.setTransactionRate}
      />
      <PaymentReceiptTab
        {...paymentReceiptTabProps(kind, editor)}
        isEditMode={isEditMode}
        isFactoryCompany={isFactoryCompany}
      />
    </div>
  );
}
