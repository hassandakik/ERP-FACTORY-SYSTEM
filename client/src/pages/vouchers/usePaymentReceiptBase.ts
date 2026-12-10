// The Payment/Receipt editor's state and data: account queries (loaded when a picker is
// first needed), the form, and hydration of the voucher being edited.
import { useEffect, useRef, useState } from "react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { isRetailManualVoucherTypeHidden } from "@/lib/retailVoucherPolicy";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import { useVoucherQueries } from "./useVoucherQueries";
import { useVoucherHydration } from "./useVoucherHydration";
import { usePaymentReceiptForm } from "./usePaymentReceiptForm";
import type { CreateAccountTab, PaymentReceiptEditor, PaymentReceiptPickerState } from "./paymentReceiptEditorTypes";
import type { VoucherWorkspaceShell } from "./useVoucherWorkspaceShell";

/** The picker's own state; the account handlers that change it come later. */
function usePickerState(): PaymentReceiptPickerState {
  const [searchValue, setSearchValue] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [selectedAccountType, setSelectedAccountType] = useState<string | null>(null);
  const [activeRowIndex, setActiveRowIndex] = useState<number | null>(null);
  const [isAutoCreating, setIsAutoCreating] = useState(false);
  return {
    searchValue,
    setSearchValue,
    highlightedIndex,
    setHighlightedIndex,
    selectedAccountId,
    setSelectedAccountId,
    selectedAccountType,
    setSelectedAccountType,
    activeRowIndex,
    setActiveRowIndex,
    isAutoCreating,
    setIsAutoCreating,
  };
}

/** Account lists load on demand: for an edit, or once a picker row or search is used. */
function useAccountSources(shell: VoucherWorkspaceShell, activeRowIndex: number | null, searchValue: string) {
  const { voucherIdToEdit, setLocation, isRetailCompany } = shell;
  const [editVoucherId, setEditVoucherId] = useState<number | null>(null);
  const [accountPickersNeeded, setAccountPickersNeeded] = useState(() => !!voucherIdToEdit);
  const queries = useVoucherQueries({
    selectedCompany: shell.selectedCompany,
    isFactoryCompany: shell.isFactoryCompany,
    isPropertiesCompany: shell.isPropertiesCompany,
    voucherIdToEdit,
    accountPickersNeeded,
    activeTab: shell.activeTab,
    isPOS: shell.isPOS,
    posLocationId: shell.posLocationId,
  });
  const { voucherToEdit } = queries;

  // Stale Daybook "edit" deep links must not reopen system-generated Retail
  // journals/credit notes in a generic write dialog. Keep the audit detail
  // available instead.
  useEffect(() => {
    if (
      isRetailCompany &&
      voucherIdToEdit &&
      voucherToEdit &&
      isRetailManualVoucherTypeHidden(voucherToEdit.voucherType)
    ) {
      setEditVoucherId(null);
      setLocation(`/voucher-detail/${voucherIdToEdit}`);
    }
  }, [isRetailCompany, voucherIdToEdit, voucherToEdit, setLocation]);

  useEffect(() => {
    if (voucherIdToEdit) setAccountPickersNeeded(true);
  }, [voucherIdToEdit]);
  useEffect(() => {
    if (activeRowIndex !== null) setAccountPickersNeeded(true);
  }, [activeRowIndex]);
  useEffect(() => {
    if (searchValue !== "") setAccountPickersNeeded(true);
  }, [searchValue]);
  return { queries, editVoucherId, setEditVoucherId, requestPickers: () => setAccountPickersNeeded(true) };
}

export function usePaymentReceiptBase(shell: VoucherWorkspaceShell) {
  const { activeTab, voucherIdToEdit } = shell;
  const {
    formatHistoricalBaseAmount: formatAmount,
    selectedCurrency,
    exchangeRate: dailyExchangeRate,
  } = useCurrencyContext();
  const [transactionRate, setTransactionRate] = useState<number | null>(null);
  const [effectiveDate, setEffectiveDate] = useState<string>("");
  const printRef = useRef<HTMLDivElement>(null);
  const picker = usePickerState();
  const [prompt, setPrompt] = useState<WhatsAppPromptState>(null);
  const [createAccountContext, setCreateAccountContext] = useState<{
    tab: CreateAccountTab;
    rowIndex?: number;
  } | null>(null);
  const sources = useAccountSources(shell, picker.activeRowIndex, picker.searchValue);
  const { queries, setEditVoucherId } = sources;

  const form = usePaymentReceiptForm({
    activeTab,
    voucherIdToEdit,
    isFactoryMode: shell.isFactoryMode,
    companyId: shell.selectedCompany?.id ?? null,
    voucherToEdit: queries.voucherToEdit,
    selectedCurrency,
    exchangeRate: transactionRate || dailyExchangeRate,
  });

  const { hydratedVoucherIdRef } = useVoucherHydration({
    voucherToEdit: queries.voucherToEdit,
    allAccounts: queries.allAccounts,
    bankAccounts: queries.bankAccounts,
    bankAccountsFetched: queries.bankAccountsFetched,
    ledgerAccounts: queries.ledgerAccounts,
    ledgerAccountsFetched: queries.ledgerAccountsFetched,
    suppliers: queries.suppliers,
    suppliersFetched: queries.suppliersFetched,
    employees: queries.employees,
    fixedAssets: queries.fixedAssets,
    customers: queries.customers,
    customersFetched: queries.customersFetched,
    factorySuppliersList: queries.factorySuppliersList,
    form: form.form,
    setTransactionRate,
    setVoucherEffectiveDate: setEffectiveDate,
  });

  useEffect(() => {
    if (voucherIdToEdit) {
      setEditVoucherId(voucherIdToEdit);
    } else {
      setEditVoucherId(null);
      hydratedVoucherIdRef.current = null;
    }
  }, [hydratedVoucherIdRef, voucherIdToEdit, setEditVoucherId]);

  const rate: Omit<PaymentReceiptEditor["rate"], "postingCurrency" | "postingRate"> = {
    selectedCurrency,
    transactionRate,
    setTransactionRate,
    effectiveDate,
    setEffectiveDate,
  };
  return {
    form,
    queries,
    editVoucherId: sources.editVoucherId,
    requestPickers: sources.requestPickers,
    picker,
    rate,
    formatAmount,
    printRef,
    createAccountContext,
    setCreateAccountContext,
    whatsappPrompt: { prompt, setPrompt },
  };
}
