// Extracted from ./VouchersModel.ts
import { useEffect } from "react";
import type { Account } from "@/components/AccountSidebar";
import { queryClient } from "@/lib/queryClient";
import { useSendWaStatementMutation } from "./vouchersPageSupport";
import type { VouchersProps } from "./vouchersPageSupport";
import { useVoucherFxWalletPayment } from "@/pages/vouchers/useVoucherFxWalletPayment";
import { useVoucherHandlers } from "@/pages/vouchers/useVoucherHandlers";
import { useVoucherSaveMutation } from "@/pages/vouchers/useVoucherSaveMutation";
import { useSidebarSync } from "@/pages/vouchers/useSidebarSync";
import { useAccountBalance } from "@/pages/vouchers/useAccountBalance";
import { useNormalIntercompanyVoucher } from "@/pages/vouchers/useNormalIntercompanyVoucher";
import { useVouchersFormModel } from "./VouchersFormModel";

export function useVouchersEntryState(posUser: { posUser: VouchersProps["posUser"] }["posUser"]) {
  const f = useVouchersFormModel({ posUser });

  const paymentAccountType = f.form.watch("paymentAccountType");
  const paymentAccountId = f.form.watch("paymentAccountId");
  const paymentAccountName = f.form.watch("paymentAccountName");
  // Normal Payment/Receipt detects only verified intercompany account IDs.
  // Any paired posting uses the existing atomic, two-company service.
  const normalIntercompany = useNormalIntercompanyVoucher({
    companyId: f.selectedCompany?.id ?? 0,
    allowLocalSupplierVouchers: !f.isPOS && !!f.selectedCompany && (!f.selectedCompany.companyType || f.selectedCompany.companyType === "erp"),
    enabled:
      f.canUseIntercompanyVouchers &&
      !f.isPOS &&
      !f.voucherIdToEdit &&
      (f.activeTab === "payment" || f.activeTab === "receipt"),
    voucherType: f.activeTab === "receipt" ? "Receipt" : "Payment",
    paymentAccountType,
    paymentAccountId,
    entries: f.entries,
  });

  const { filteredSidebarAccounts, selectedAccount } = useSidebarSync({
    sidebarAccounts: f.sidebarAccounts,
    sidebarSearchValue: f.sidebarSearchValue,
    paymentAccountId,
    paymentAccountType,
    sidebarHighlightedIndex: f.sidebarHighlightedIndex,
    setSidebarHighlightedIndex: f.setSidebarHighlightedIndex,
    entries: f.entries,
    activeRowIndex: f.activeRowIndex,
    allAccounts: f.allAccounts,
  });

  const { accountBalance, accountCurrencyBalances } = useAccountBalance({
    paymentAccountType,
    paymentAccountId,
    bankAccounts: f.bankAccounts,
    selectedAccountOpeningBalance: selectedAccount?.openingBalance,
    sidebarAccounts: f.sidebarAccounts,
  });

  const { handleSidebarAccountSelect, handleAmountCommit, handleAutoCreateAccount } = useVoucherHandlers({
    form: f.form,
    append: f.append,
    activeRowIndex: f.activeRowIndex,
    setActiveRowIndex: f.setActiveRowIndex,
    sidebarAccounts: f.sidebarAccounts,
    selectedCompany: f.selectedCompany,
    setIsAutoCreating: f.setIsAutoCreating,
    queryClient,
    toast: f.toast,
    setSelectedAccountId: f.setSelectedAccountId,
    setSelectedAccountType: f.setSelectedAccountType,
    setSidebarSearchValue: f.setSidebarSearchValue,
    setSidebarHighlightedIndex: f.setSidebarHighlightedIndex,
  });

  const {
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
    postWalletPayment,
    confirmWalletPayment,
    resetWalletPayment,
  } = useVoucherFxWalletPayment({
    selectedCompany: f.selectedCompany,
    isFactoryMode: f.isFactoryMode,
    isFactoryCompany: f.isFactoryCompany,
    isPOS: f.isPOS,
    activeTab: f.activeTab,
    voucherIdToEdit: f.voucherIdToEdit,
    paymentAccountType,
    paymentAccountId,
    entries: f.entries,
    form: f.form,
    payFromAccounts: f.payFromAccounts,
  });

  const saveMutation = useVoucherSaveMutation({
    activeTab: f.activeTab,
    voucherIdToEdit: f.voucherIdToEdit,
    isWalletPayment,
    fxWalletDraft:
      isWalletPayment && selectedFxWallet
        ? {
            eurBalance: selectedFxWallet.state.eur,
            bookUsd: selectedFxWallet.state.totalBookUsd,
            payoutCurrency: fxPayoutCurrency,
          }
        : null,
    postWalletPayment,
    resetWalletPayment,
    selectedCurrency: f.selectedCurrency,
    voucherEffectiveDate: f.voucherEffectiveDate,
    modeApiRequest: f.modeApiRequest,
    paymentPostingCurrency: f.paymentPostingCurrency,
    paymentPostingRate: f.paymentPostingRate,
    paymentAccountType,
    paymentAccountId,
    selectedCompany: f.selectedCompany,
    modePrefix: f.modePrefix,
    setLocation: f.setLocation,
    form: f.form,
    toast: f.toast,
    setWaPendingPrompt: f.setWaPendingPrompt,
    discardPaymentDraft: f.discardPaymentDraft,
  });

  const sendWaStatementMutation = useSendWaStatementMutation({
    appMode: f.appMode,
    modeApiRequest: f.modeApiRequest,
    toast: f.toast,
    setWaPendingPrompt: f.setWaPendingPrompt,
  });

  const handleOpenCreateAccountModal = (tab: "payment" | "receipt" | "journal", rowIndex?: number) => {
    f.setCreateAccountContext({ tab, rowIndex });
    f.setShowCreateAccountModal(true);
  };

  const handleAccountCreated = async (account: { id: number; name: string; type: string }) => {
    if (!f.createAccountContext) return;
    if (f.createAccountContext.tab === "payment" || f.createAccountContext.tab === "receipt") {
      const accountObj: Account = {
        id: account.id,
        name: account.name,
        type: account.type as
          "customer" | "ledger" | "bank" | "supplier" | "employee" | "fixedAsset" | "factorySupplier",
        code: "",
      };
      handleSidebarAccountSelect(accountObj);
    }
    f.setCreateAccountContext(null);
  };

  const { activeRowIndex, watchedEntries, setSidebarSearchValue, setSidebarHighlightedIndex } = f;
  useEffect(() => {
    if (activeRowIndex !== null) {
      const activeEntry = watchedEntries[activeRowIndex];
      if (activeEntry) {
        setSidebarSearchValue(activeEntry.accountName || "");
        setSidebarHighlightedIndex(0);
      }
    }
  }, [watchedEntries, activeRowIndex, setSidebarSearchValue, setSidebarHighlightedIndex]);
  return {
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
  };
}
