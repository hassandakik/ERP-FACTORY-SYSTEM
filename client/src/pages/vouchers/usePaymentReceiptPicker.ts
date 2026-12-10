// The Payment/Receipt account picker: the pay-from account and its balance, the sidebar
// list, and the handlers that put an account or amount on a row.
import { useEffect } from "react";
import type { Account } from "@/components/AccountSidebar";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { Company } from "@/contexts/CompanyContext";
import type { toast as showToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useSidebarSync } from "./useSidebarSync";
import { useAccountBalance } from "./useAccountBalance";
import { useVoucherHandlers } from "./useVoucherHandlers";
import type { BankAccount } from "./voucherTypes";
import type { PaymentReceiptForm } from "./usePaymentReceiptForm";
import type { PaymentReceiptEditor, PaymentReceiptPickerState } from "./paymentReceiptEditorTypes";

export interface PaymentReceiptPickerInput {
  form: PaymentReceiptForm;
  state: PaymentReceiptPickerState;
  sidebarAccounts: Account[];
  allAccounts: CombinedAccount[];
  bankAccounts: BankAccount[];
  selectedCompany: Company | null;
  toast: typeof showToast;
}

export function usePaymentReceiptPicker({
  form: f,
  state,
  sidebarAccounts,
  allAccounts,
  bankAccounts,
  selectedCompany,
  toast,
}: PaymentReceiptPickerInput): Pick<PaymentReceiptEditor, "paymentAccount" | "picker"> & {
  filteredSidebarAccounts: Account[];
} {
  const { form } = f;
  const paymentAccountType = form.watch("paymentAccountType");
  const paymentAccountId = form.watch("paymentAccountId");
  const paymentAccountName = form.watch("paymentAccountName");
  const { activeRowIndex, setSearchValue, setHighlightedIndex } = state;

  const { filteredSidebarAccounts, selectedAccount } = useSidebarSync({
    sidebarAccounts,
    sidebarSearchValue: state.searchValue,
    paymentAccountId,
    paymentAccountType,
    sidebarHighlightedIndex: state.highlightedIndex,
    setSidebarHighlightedIndex: setHighlightedIndex,
    entries: f.entries,
    activeRowIndex,
    allAccounts,
  });

  const { accountBalance, accountCurrencyBalances } = useAccountBalance({
    paymentAccountType,
    paymentAccountId,
    bankAccounts,
    selectedAccountOpeningBalance: selectedAccount?.openingBalance,
    sidebarAccounts,
  });

  const handlers = useVoucherHandlers({
    form,
    append: f.fieldArray.append,
    activeRowIndex,
    setActiveRowIndex: state.setActiveRowIndex,
    sidebarAccounts,
    selectedCompany,
    setIsAutoCreating: state.setIsAutoCreating,
    queryClient,
    toast,
    setSelectedAccountId: state.setSelectedAccountId,
    setSelectedAccountType: state.setSelectedAccountType,
    setSidebarSearchValue: setSearchValue,
    setSidebarHighlightedIndex: setHighlightedIndex,
  });

  // The sidebar search follows the account on the row being edited.
  const { watchedEntries } = f;
  useEffect(() => {
    if (activeRowIndex !== null) {
      const activeEntry = watchedEntries[activeRowIndex];
      if (activeEntry) {
        setSearchValue(activeEntry.accountName || "");
        setHighlightedIndex(0);
      }
    }
  }, [watchedEntries, activeRowIndex, setSearchValue, setHighlightedIndex]);

  return {
    filteredSidebarAccounts,
    paymentAccount: {
      id: paymentAccountId,
      type: paymentAccountType,
      name: paymentAccountName,
      balance: accountBalance,
      currencyBalances: accountCurrencyBalances,
    },
    picker: {
      searchValue: state.searchValue,
      setSearchValue,
      highlightedIndex: state.highlightedIndex,
      setHighlightedIndex,
      selectedAccountId: state.selectedAccountId,
      selectedAccountType: state.selectedAccountType,
      activeRowIndex,
      setActiveRowIndex: state.setActiveRowIndex,
      selectAccount: (account) => void handlers.handleSidebarAccountSelect(account),
      commitAmount: (rowIndex) => void handlers.handleAmountCommit(rowIndex),
      autoCreateAccount: handlers.handleAutoCreateAccount,
      isAutoCreating: state.isAutoCreating,
    },
  };
}
