import { draftInCurrency } from "../voucherMoney";
import { type KeyboardEvent } from "react";
import type { JournalFormData, JournalFormProps } from "./types";
import { emptyJournal, useJournalFormState } from "./useJournalFormState";
import { useJournalAccountSidebar } from "./useJournalAccountSidebar";
import { useJournalFormSubmit } from "./useJournalFormSubmit";

export function useJournalFormModel(props: JournalFormProps) {
  const {
    activeJournalRow,
    allAccounts,
    appMode,
    appendJournal,
    bankAccounts,
    bankAccountsFetched,
    customers,
    customersFetched,
    discardJournalDraft,
    employees,
    factorySuppliersList,
    fixedAssets,
    formatAmount,
    hasJournalDraft,
    hydratedVoucherIdRef,
    journalDraft,
    journalDraftAge,
    journalEffectiveDate,
    journalEntries,
    journalFields,
    journalForm,
    ledgerAccounts,
    ledgerAccountsFetched,
    modeApiRequest,
    modePrefix,
    money,
    postingRate,
    removeJournal,
    selectedCompany,
    selectedCurrency,
    setAccountPickersNeeded,
    setActiveJournalRowState,
    setJournalEffectiveDate,
    setLiveAccountSearch,
    setLocation,
    setTransactionRate,
    setWaPendingPrompt,
    sidebarAccounts,
    suppliers,
    suppliersFetched,
    toast,
    totalCredit,
    totalDebit,
    transactionRate,
    voucherIdToEdit,
    voucherToEdit,
    waPendingPrompt,
  } = useJournalFormState(props);
  const {
    createAccountContext,
    filteredJournalAccounts,
    focusVisibleJournalInput,
    getAccountBalance,
    handleJournalAccountSelect,
    handleJournalTypeChange,
    journalAccountHighlightedIndex,
    journalAccountSearchTerm,
    journalSidebarRef,
    setActiveJournalRow,
    setCreateAccountContext,
    setJournalAccountHighlightedIndex,
    setJournalAccountSearchTerm,
    setJournalAccountSearchTermState,
    setShowAccountSidebar,
    setShowCreateAccountModal,
    showAccountSidebar,
    showCreateAccountModal,
  } = useJournalAccountSidebar({
    activeJournalRow,
    allAccounts,
    bankAccounts,
    bankAccountsFetched,
    customers,
    customersFetched,
    employees,
    factorySuppliersList,
    fixedAssets,
    hydratedVoucherIdRef,
    journalForm,
    ledgerAccounts,
    ledgerAccountsFetched,
    setActiveJournalRowState,
    setJournalEffectiveDate,
    setLiveAccountSearch,
    setTransactionRate,
    sidebarAccounts,
    suppliers,
    suppliersFetched,
    voucherToEdit,
  });
  const { handleExportJournalVoucher, journalMutation, onJournalSubmit, sendWaStatementMutation } =
    useJournalFormSubmit({
      appMode,
      discardJournalDraft,
      journalEffectiveDate,
      journalForm,
      modeApiRequest,
      modePrefix,
      money,
      postingRate,
      selectedCompany,
      selectedCurrency,
      setLocation,
      setWaPendingPrompt,
      toast,
      totalCredit,
      totalDebit,
      voucherIdToEdit,
    });
  const { handleAccountCreated, handleJournalKeyDown, handleOpenCreateAccountModal, restoreJournalDraft } =
    useJournalFormRowActions({
      appendJournal,
      createAccountContext,
      discardJournalDraft,
      focusVisibleJournalInput,
      journalDraft,
      journalFields,
      journalForm,
      money,
      setActiveJournalRowState,
      setCreateAccountContext,
      setJournalAccountSearchTermState,
      setShowAccountSidebar,
      setShowCreateAccountModal,
    });

  return {
    voucherIdToEdit,
    hydratedVoucherIdRef,
    selectedCompany,
    modeApiRequest,
    selectedCurrency,
    money,
    formatAmount,
    transactionRate: selectedCurrency === "ZMW" ? postingRate : transactionRate,
    setTransactionRate,
    journalEffectiveDate,
    setJournalEffectiveDate,
    voucherToEdit,
    journalForm,
    journalFields,
    appendJournal,
    removeJournal,
    journalEntries,
    totalDebit,
    totalCredit,
    hasJournalDraft,
    journalDraftAge,
    discardJournalDraft,
    restoreJournalDraft,
    activeJournalRow,
    setActiveJournalRow,
    showAccountSidebar,
    setShowAccountSidebar,
    journalAccountSearchTerm,
    setJournalAccountSearchTerm,
    journalAccountHighlightedIndex,
    setJournalAccountHighlightedIndex,
    journalSidebarRef,
    filteredJournalAccounts,
    handleJournalAccountSelect,
    getAccountBalance,
    handleJournalTypeChange,
    handleJournalKeyDown,
    onJournalSubmit,
    journalMutation,
    handleExportJournalVoucher,
    setAccountPickersNeeded,
    showCreateAccountModal,
    setShowCreateAccountModal,
    createAccountContext,
    setCreateAccountContext,
    handleOpenCreateAccountModal,
    handleAccountCreated,
    waPendingPrompt,
    setWaPendingPrompt,
    sendWaStatementMutation,
  };
}

function useJournalFormRowActions({
  appendJournal,
  createAccountContext,
  discardJournalDraft,
  focusVisibleJournalInput,
  journalDraft,
  journalFields,
  journalForm,
  money,
  setActiveJournalRowState,
  setCreateAccountContext,
  setJournalAccountSearchTermState,
  setShowAccountSidebar,
  setShowCreateAccountModal,
}: Pick<
  Awaited<ReturnType<typeof useJournalFormState>> & Awaited<ReturnType<typeof useJournalAccountSidebar>>,
  | "appendJournal"
  | "createAccountContext"
  | "discardJournalDraft"
  | "focusVisibleJournalInput"
  | "journalDraft"
  | "journalFields"
  | "journalForm"
  | "money"
  | "setActiveJournalRowState"
  | "setCreateAccountContext"
  | "setJournalAccountSearchTermState"
  | "setShowAccountSidebar"
  | "setShowCreateAccountModal"
>) {
  const handleJournalKeyDown = (event: KeyboardEvent, rowIndex: number, fieldName: "type" | "account" | "amount") => {
    const isLastRow = rowIndex === journalFields.length - 1;
    const focus = (selector: string, select = false, delay = 50) =>
      setTimeout(() => {
        const element = document.querySelector(selector) as HTMLInputElement | null;
        element?.focus();
        if (select) element?.select();
      }, delay);
    if (fieldName !== "amount") return;
    const nextRow = rowIndex + 1;
    if (event.key === "Tab" || event.key === "Enter") {
      advanceRow();
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focus(`[data-testid="input-journal-account-${rowIndex}"]`);
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (!isLastRow) focus(`[data-testid="input-journal-type-${nextRow}"]`);
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      moveVertically();
    }
    function advanceRow() {
      if (event.key === "Tab" && event.shiftKey) return;
      event.preventDefault();
      if (isLastRow)
        appendJournal({
          type: "DR",
          accountType: "ledger",
          accountId: 0,
          accountName: "",
          amount: "",
          narration: "",
        });
      focus(`[data-testid="input-journal-type-${nextRow}"]`, false, event.key === "Tab" || isLastRow ? 100 : 50);
    }
    function moveVertically() {
      const target = event.key === "ArrowUp" ? rowIndex - 1 : nextRow;
      if (target >= 0 && target < journalFields.length) focus(`[data-testid="input-journal-amount-${target}"]`, true);
    }
  };

  const handleOpenCreateAccountModal = (tab: "payment" | "receipt" | "journal", rowIndex?: number) => {
    setCreateAccountContext({ tab, rowIndex });
    setShowCreateAccountModal(true);
  };
  const handleAccountCreated = (account: { id: number; name: string; type: string }) => {
    if (!createAccountContext) return;
    if (createAccountContext.tab === "journal" && createAccountContext.rowIndex !== undefined) {
      const rowIndex = createAccountContext.rowIndex;
      journalForm.setValue(`entries.${rowIndex}.accountType`, "ledger");
      journalForm.setValue(`entries.${rowIndex}.accountId`, account.id);
      journalForm.setValue(`entries.${rowIndex}.accountName`, account.name);
      setJournalAccountSearchTermState("");
      setActiveJournalRowState(null);
      setShowAccountSidebar(false);
      focusVisibleJournalInput(
        [`input-journal-amount-${rowIndex}`, `input-journal-amount-mobile-${rowIndex}`],
        true,
        0
      );
    }
    setCreateAccountContext(null);
  };

  const restoreJournalDraft = () => {
    const data = journalDraft?.data;
    if (typeof data === "object" && data !== null) {
      const draft = draftInCurrency(data as Partial<JournalFormData> & { voucherDate?: string | Date }, money.currency);
      const rawDate = draft.voucherDate;
      const voucherDate = rawDate instanceof Date ? rawDate : rawDate ? new Date(rawDate) : new Date();
      journalForm.reset({ ...emptyJournal(), ...draft, voucherDate });
    }
    void discardJournalDraft();
  };
  return { handleAccountCreated, handleJournalKeyDown, handleOpenCreateAccountModal, restoreJournalDraft };
}
