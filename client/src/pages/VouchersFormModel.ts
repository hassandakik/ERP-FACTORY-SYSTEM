// Extracted from ./VouchersModel.ts: voucher form state, currency and intercompany wiring for the Vouchers page.
import { useEffect, useMemo } from "react";
import { useForm, useFieldArray, useWatch } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { format } from "date-fns";
import { useZmwVoucherRate } from "@/hooks/useZmwVoucherRate";
import type { VouchersProps } from "./vouchersPageSupport";
import { useFormDraft } from "@/hooks/useFormDraft";
import { useVoucherHydration } from "@/pages/vouchers/useVoucherHydration";
import { voucherFormSchema } from "@/pages/vouchers/voucherTypes";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { useVouchersFormState } from "./useVouchersFormState";

export function useVouchersFormModel({ posUser }: { posUser: { posUser: VouchersProps["posUser"] }["posUser"] }) {
  const vouchersFormState = useVouchersFormState(posUser);
  const {
    toast,
    selectedCompany,
    appMode,
    modeApiRequest,
    isFactoryCompany,
    canUseIntercompanyVouchers,
    isAutoCreating,
    setIsAutoCreating,
    formatAmount,
    selectedCurrency,
    transactionRate,
    setTransactionRate,
    exchangeRate,
    voucherEffectiveDate,
    setVoucherEffectiveDate,
    setLocation,
    printRef,
    isPOS,
    showOptionalDrafts,
    voucherIdToEdit,
    editVoucherId,
    setEditVoucherId,
    setAccountPickersNeeded,
    isFactoryMode,
    visibleSidebarGroups,
    visibleVoucherTabs,
    canShowVoucherTab,
    activeTab,
    setActiveTab,
    modePrefix,
    sidebarSearchValue,
    setSidebarSearchValue,
    sidebarHighlightedIndex,
    setSidebarHighlightedIndex,
    selectedAccountId,
    setSelectedAccountId,
    selectedAccountType,
    setSelectedAccountType,
    activeRowIndex,
    setActiveRowIndex,
    waPendingPrompt,
    setWaPendingPrompt,
    showCreateAccountModal,
    setShowCreateAccountModal,
    createAccountContext,
    setCreateAccountContext,
    bankAccounts,
    bankAccountsFetched,
    bankAccountsError,
    refetchBankAccounts,
    ledgerAccounts,
    ledgerAccountsFetched,
    ledgerAccountsError,
    refetchLedgerAccounts,
    suppliers,
    suppliersFetched,
    customers,
    customersFetched,
    employees,
    fixedAssets,
    factorySuppliersList,
    sidebarAccounts,
    sidebarAccountsError,
    refetchSidebarAccounts,
    voucherToEdit,
    allAccounts,
    payFromAccounts,
    setLiveAccountSearch,
  } = vouchersFormState;

  const form = useForm<VoucherFormData>({
    resolver: zodResolver(voucherFormSchema),
    defaultValues: {
      paymentAccountType: "bank",
      paymentAccountId: 0,
      paymentAccountName: "",
      voucherDate: new Date(),
      entries: [{ accountType: "ledger", accountId: 0, accountName: "", amount: "" }],
      paymentAccountNarration: "",
      notes: "",
      optional: false,
    },
  });

  const fieldArray = useFieldArray({ control: form.control, name: "entries" });
  const { append } = fieldArray;
  const entries = form.watch("entries");
  const paymentVoucherDate = format(form.watch("voucherDate") ?? new Date(), "yyyy-MM-dd");
  const { rate: dateSpecificZmwRate } = useZmwVoucherRate(paymentVoucherDate);
  const priorZmwRate = Number(voucherToEdit?.exchangeRate);
  const isEditingZmw = !!voucherIdToEdit && voucherToEdit?.currency === "ZMW";
  // Editing a historical document keeps its original native currency,
  // independently of the current user's currency-toggle preference.
  const paymentPostingCurrency =
    voucherIdToEdit && ["ZMW", "CFA", "USD", "EUR"].includes(voucherToEdit?.currency ?? "")
      ? (voucherToEdit?.currency ?? selectedCurrency)
      : selectedCurrency;
  const paymentPostingRate =
    paymentPostingCurrency === "ZMW"
      ? isEditingZmw
        ? Number.isFinite(priorZmwRate) && priorZmwRate > 0
          ? priorZmwRate
          : null
        : dateSpecificZmwRate
      : voucherIdToEdit && paymentPostingCurrency === "EUR"
        ? // A EUR voucher (FX agent wallet payment) keeps the rate it was saved at.
          Number.isFinite(priorZmwRate) && priorZmwRate > 0
          ? priorZmwRate
          : null
        : exchangeRate;
  const watchedEntries = useWatch({ control: form.control, name: "entries" });
  const total = entries.reduce((sum, entry) => sum + (parseFloat(entry.amount) || 0), 0);

  const originalTotal = useMemo(() => {
    if (!voucherIdToEdit || !voucherToEdit) return 0;
    const parsed = parseFloat(String(voucherToEdit?.totalAmount ?? "0"));
    return isNaN(parsed) ? 0 : parsed;
  }, [voucherIdToEdit, voucherToEdit]);

  const paymentDraftMode = isFactoryMode ? "factory" : "erp";
  const paymentDraftType = activeTab === "receipt" ? "voucher-receipt" : "voucher-payment";
  const {
    hasDraft: hasPaymentDraft,
    draftAge: paymentDraftAge,
    draft: paymentDraft,
    scheduleSave: schedulePaymentSave,
    discardDraft: discardPaymentDraft,
  } = useFormDraft({
    entityType: paymentDraftType,
    mode: paymentDraftMode,
    companyId: selectedCompany?.id ?? null,
    enabled: !voucherIdToEdit && (activeTab === "payment" || activeTab === "receipt"),
  });

  // Subscribe to changes instead of calling watch() during render: a whole-form
  // watch() re-rendered the entire voucher workspace on every keystroke.
  useEffect(() => {
    if (voucherIdToEdit || (activeTab !== "payment" && activeTab !== "receipt")) return;
    schedulePaymentSave(form.getValues());
    const subscription = form.watch(() => schedulePaymentSave(form.getValues()));
    return () => subscription.unsubscribe();
  }, [activeTab, form, schedulePaymentSave, voucherIdToEdit]);

  const { hydratedVoucherIdRef } = useVoucherHydration({
    voucherToEdit,
    allAccounts,
    bankAccounts,
    bankAccountsFetched,
    ledgerAccounts,
    ledgerAccountsFetched,
    suppliers,
    suppliersFetched,
    employees,
    fixedAssets,
    customers,
    customersFetched,
    factorySuppliersList,
    form,
    setTransactionRate,
    setVoucherEffectiveDate,
  });

  useEffect(() => {
    if (voucherIdToEdit) {
      setEditVoucherId(voucherIdToEdit);
    } else {
      setEditVoucherId(null);
      hydratedVoucherIdRef.current = null;
    }
  }, [hydratedVoucherIdRef, voucherIdToEdit, setEditVoucherId]);

  return {
    toast,
    selectedCompany,
    appMode,
    modeApiRequest,
    isFactoryCompany,
    canUseIntercompanyVouchers,
    isAutoCreating,
    setIsAutoCreating,
    formatAmount,
    selectedCurrency,
    transactionRate,
    setTransactionRate,
    voucherEffectiveDate,
    setVoucherEffectiveDate,
    setLocation,
    printRef,
    isPOS,
    showOptionalDrafts,
    voucherIdToEdit,
    editVoucherId,
    setAccountPickersNeeded,
    isFactoryMode,
    visibleSidebarGroups,
    visibleVoucherTabs,
    canShowVoucherTab,
    activeTab,
    setActiveTab,
    modePrefix,
    sidebarSearchValue,
    setSidebarSearchValue,
    sidebarHighlightedIndex,
    setSidebarHighlightedIndex,
    selectedAccountId,
    setSelectedAccountId,
    selectedAccountType,
    setSelectedAccountType,
    activeRowIndex,
    setActiveRowIndex,
    waPendingPrompt,
    setWaPendingPrompt,
    showCreateAccountModal,
    setShowCreateAccountModal,
    createAccountContext,
    setCreateAccountContext,
    bankAccounts,
    bankAccountsError,
    refetchBankAccounts,
    ledgerAccountsError,
    refetchLedgerAccounts,
    sidebarAccounts,
    sidebarAccountsError,
    refetchSidebarAccounts,
    voucherToEdit,
    allAccounts,
    payFromAccounts,
    setLiveAccountSearch,
    form,
    fieldArray,
    append,
    entries,
    paymentPostingCurrency,
    paymentPostingRate,
    watchedEntries,
    total,
    originalTotal,
    hasPaymentDraft,
    paymentDraftAge,
    paymentDraft,
    discardPaymentDraft,
  };
}
