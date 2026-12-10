// Extracted from ./Vouchers.tsx: state, queries and handlers for Vouchers.
import { format } from "date-fns";
import { useReactToPrint } from "react-to-print";
import type { VouchersProps } from "./vouchersPageSupport";
import { exportVoucherHelper } from "@/pages/vouchers/voucherActions";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { useVouchersEntryState } from "./useVouchersEntryState";

export function useVouchersModel({ posUser }: { posUser: VouchersProps["posUser"] }) {
  const vouchersEntryState = useVouchersEntryState(posUser);
  const {
    f,
    paymentAccountType,
    paymentAccountId,
    paymentAccountName,
    normalIntercompany,
    filteredSidebarAccounts,
    accountBalance,
    accountCurrencyBalances,
    handleSidebarAccountSelect,
    handleAmountCommit,
    handleAutoCreateAccount,
    fxWalletsLoading,
    selectedFxWallet,
    isWalletPayment,
    fxPaymentRate,
    setFxPaymentRate,
    fxPayoutCurrency,
    fxSupplierId,
    fxSupplierEurBalance,
    fxSupplierEurBasis,
    fxSupplierBalanceLoading,
    changeFxPayoutCurrency,
    paymentPayFromAccounts,
    confirmWalletPayment,
    saveMutation,
    sendWaStatementMutation,
    handleOpenCreateAccountModal,
    handleAccountCreated,
  } = vouchersEntryState;

  const restorePaymentDraft = () => {
    if (f.paymentDraft?.data) {
      const d = f.paymentDraft.data as unknown as object & { voucherDate: unknown } & {
        voucherDate: string | number | Date;
      };
      f.form.reset({ ...d, voucherDate: d.voucherDate ? new Date(d.voucherDate) : new Date() });
    }
    f.discardPaymentDraft();
  };

  const handlePrint = useReactToPrint({
    contentRef: f.printRef,
    documentTitle: `${f.activeTab === "payment" ? "Payment" : "Receipt"}-Voucher-${format(f.form.watch("voucherDate"), "yyyy-MM-dd")}`,
  });

  const handleExportVoucher = (detailed: boolean) =>
    exportVoucherHelper({ formData: f.form.getValues(), activeTab: f.activeTab, toast: f.toast, detailed });

  const onSubmit = async (data: VoucherFormData) => {
    if (
      !(isWalletPayment && data.optional) &&
      f.paymentPostingCurrency === "ZMW" &&
      (!f.paymentPostingRate || f.paymentPostingRate <= 0)
    ) {
      f.toast({
        title: "Approved USD/ZMW rate required",
        description: "Enter a company exchange rate effective on the voucher date before posting.",
        variant: "destructive",
      });
      return;
    }
    const validEntries = data.entries.filter((entry) => entry.accountId > 0 && parseFloat(entry.amount || "0") > 0);
    if (validEntries.length === 0) {
      f.toast({
        title: "Validation Error",
        description: "Please add at least one entry with an account and a positive amount.",
        variant: "destructive",
      });
      return;
    }
    const totalDebits = validEntries.reduce((sum, entry) => {
      const amount = parseFloat(entry.amount);
      return sum + (isNaN(amount) ? 0 : amount);
    }, 0);
    if (isNaN(totalDebits) || totalDebits <= 0) {
      f.toast({
        title: "Validation Error",
        description: "Invalid amounts detected. Please check your entries.",
        variant: "destructive",
      });
      return;
    }
    let intercompanyMirror;
    try {
      intercompanyMirror = normalIntercompany.buildMirror();
    } catch (error) {
      f.toast({
        title: "Verify linked company transfer",
        description: error instanceof Error ? error.message : "Verify the actual bank/cash accounts.",
        variant: "destructive",
      });
      return;
    }
    if (intercompanyMirror && isWalletPayment) {
      f.toast({
        title: "Choose a normal bank/cash account",
        description: "FX wallet settlement cannot also post a paired intercompany cash transfer.",
        variant: "destructive",
      });
      return;
    }
    if (isWalletPayment && !data.optional && !(await confirmWalletPayment(validEntries, f.toast))) return;
    saveMutation.mutate({
      ...data,
      entries: validEntries,
      ...(intercompanyMirror ? { intercompanyMirror } : {}),
      ...(normalIntercompany.localSupplierVoucher && !intercompanyMirror ? { localSupplierVoucher: true as const } : {}),
    });
  };

  return {
    selectedCompany: f.selectedCompany,
    modeApiRequest: f.modeApiRequest,
    isFactoryCompany: f.isFactoryCompany,
    appMode: f.appMode,
    isAutoCreating: f.isAutoCreating,
    formatAmount: f.formatAmount,
    selectedCurrency: f.selectedCurrency,
    transactionRate: f.transactionRate,
    setTransactionRate: f.setTransactionRate,
    voucherEffectiveDate: f.voucherEffectiveDate,
    setVoucherEffectiveDate: f.setVoucherEffectiveDate,
    setLocation: f.setLocation,
    printRef: f.printRef,
    isPOS: f.isPOS,
    showOptionalDrafts: f.showOptionalDrafts,
    voucherIdToEdit: f.voucherIdToEdit,
    editVoucherId: f.editVoucherId,
    setAccountPickersNeeded: f.setAccountPickersNeeded,
    isFactoryMode: f.isFactoryMode,
    visibleSidebarGroups: f.visibleSidebarGroups,
    visibleVoucherTabs: f.visibleVoucherTabs,
    canShowVoucherTab: f.canShowVoucherTab,
    activeTab: f.activeTab,
    setActiveTab: f.setActiveTab,
    sidebarSearchValue: f.sidebarSearchValue,
    setSidebarSearchValue: f.setSidebarSearchValue,
    sidebarHighlightedIndex: f.sidebarHighlightedIndex,
    setSidebarHighlightedIndex: f.setSidebarHighlightedIndex,
    selectedAccountId: f.selectedAccountId,
    selectedAccountType: f.selectedAccountType,
    activeRowIndex: f.activeRowIndex,
    setActiveRowIndex: f.setActiveRowIndex,
    waPendingPrompt: f.waPendingPrompt,
    setWaPendingPrompt: f.setWaPendingPrompt,
    showCreateAccountModal: f.showCreateAccountModal,
    setShowCreateAccountModal: f.setShowCreateAccountModal,
    setCreateAccountContext: f.setCreateAccountContext,
    bankAccountsError: f.bankAccountsError,
    refetchBankAccounts: f.refetchBankAccounts,
    ledgerAccountsError: f.ledgerAccountsError,
    refetchLedgerAccounts: f.refetchLedgerAccounts,
    sidebarAccounts: f.sidebarAccounts,
    sidebarAccountsError: f.sidebarAccountsError,
    refetchSidebarAccounts: f.refetchSidebarAccounts,
    voucherToEdit: f.voucherToEdit,
    allAccounts: f.allAccounts,
    payFromAccounts: f.payFromAccounts,
    setLiveAccountSearch: f.setLiveAccountSearch,
    form: f.form,
    fieldArray: f.fieldArray,
    entries: f.entries,
    paymentPostingCurrency: f.paymentPostingCurrency,
    paymentPostingRate: f.paymentPostingRate,
    total: f.total,
    originalTotal: f.originalTotal,
    hasPaymentDraft: f.hasPaymentDraft,
    paymentDraftAge: f.paymentDraftAge,
    discardPaymentDraft: f.discardPaymentDraft,
    paymentAccountType,
    paymentAccountId,
    paymentAccountName,
    normalIntercompany,
    filteredSidebarAccounts,
    accountBalance,
    accountCurrencyBalances,
    handleSidebarAccountSelect,
    handleAmountCommit,
    handleAutoCreateAccount,
    fxWalletsLoading,
    selectedFxWallet,
    fxPaymentRate,
    setFxPaymentRate,
    fxPayoutCurrency,
    fxSupplierId,
    fxSupplierEurBalance,
    fxSupplierEurBasis,
    fxSupplierBalanceLoading,
    changeFxPayoutCurrency,
    paymentPayFromAccounts,
    saveMutation,
    sendWaStatementMutation,
    handleOpenCreateAccountModal,
    handleAccountCreated,
    restorePaymentDraft,
    handlePrint,
    handleExportVoucher,
    onSubmit,
  };
}
export type VouchersModel = ReturnType<typeof useVouchersModel>;
