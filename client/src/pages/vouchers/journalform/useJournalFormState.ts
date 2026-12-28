// Extracted from ./useJournalFormModel.tsx to keep that module under the source-size cap.
import { journalAccountOptions } from "./journalAccountOptions";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { format } from "date-fns";
import { useZmwVoucherRate } from "@/hooks/useZmwVoucherRate";
import { useFormDraft } from "@/hooks/useFormDraft";
import type { JournalFormData, JournalFormProps } from "./types";
import { journalFormSchema } from "./utils";
import { draftData, draftWithCurrency, voucherMoney } from "../voucherMoney";
import { useJournalBalances } from "./useJournalBalances";
import { useJournalFormSetup } from "./useJournalFormSetup";

export function isOfflineQueued(error: unknown): boolean {
  return error instanceof Error && error.name === "OfflineQueued";
}

export function isGloballyHandled(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "_handledGlobally" in error &&
    (error as { _handledGlobally?: boolean })._handledGlobally === true
  );
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function emptyJournal(): JournalFormData {
  return {
    voucherDate: new Date(),
    entries: [{ type: "DR", accountType: "ledger", accountId: 0, accountName: "", amount: "" }],
    notes: "",
    optional: false,
  };
}

export function useJournalFormState(props: JournalFormProps) {
  const setup = useJournalFormSetup(props);
  const {
    voucherIdToEdit,
    isPOS,
    toast,
    selectedCompany,
    appMode,
    modeApiRequest,
    isFactoryMode,
    modePrefix,
    setLocation,
    formatAmount,
    preferredCurrency,
    transactionRate,
    setTransactionRate,
    journalEffectiveDate,
    setJournalEffectiveDate,
    waPendingPrompt,
    setWaPendingPrompt,
    setAccountPickersNeeded,
    hydratedVoucherIdRef,
    bankAccounts,
    bankAccountsFetched,
    ledgerAccounts,
    ledgerAccountsFetched,
    suppliers,
    suppliersFetched,
    factorySuppliersList,
    customers,
    customersFetched,
    employees,
    fixedAssets,
    sidebarAccounts,
    setLiveAccountSearch,
    supplierSearchResults,
    customerSearchResults,
    voucherToEdit,
  } = setup;

  const selectedCurrency =
    voucherIdToEdit &&
    (voucherToEdit?.currency === "ZMW" || voucherToEdit?.currency === "CFA" || voucherToEdit?.currency === "USD")
      ? voucherToEdit.currency
      : preferredCurrency;

  useEffect(() => {
    if (voucherIdToEdit) setAccountPickersNeeded(true);
  }, [voucherIdToEdit, setAccountPickersNeeded]);

  const allAccounts = useMemo(
    () =>
      journalAccountOptions({
        ledgerAccounts,
        bankAccounts,
        suppliers,
        supplierSearchResults,
        employees,
        fixedAssets,
        customers,
        customerSearchResults,
        factorySuppliersList,
      }),
    [
      ledgerAccounts,
      bankAccounts,
      suppliers,
      supplierSearchResults,
      employees,
      fixedAssets,
      customers,
      customerSearchResults,
      factorySuppliersList,
    ]
  );

  const journalForm = useForm<JournalFormData>({
    resolver: zodResolver(journalFormSchema),
    defaultValues: emptyJournal(),
  });
  const {
    fields: journalFields,
    append: appendJournal,
    remove: removeJournal,
  } = useFieldArray({
    control: journalForm.control,
    name: "entries",
  });
  const journalEntries = journalForm.watch("entries");
  const journalDateForRate = format(journalForm.watch("voucherDate") ?? new Date(), "yyyy-MM-dd");
  const { rate: datedZmwRate } = useZmwVoucherRate(journalDateForRate);
  const storedZmwRate = Number(voucherToEdit?.exchangeRate);
  const lockedJournalRate =
    voucherIdToEdit && voucherToEdit?.currency === "ZMW"
      ? Number.isFinite(storedZmwRate) && storedZmwRate > 0
        ? storedZmwRate
        : null
      : datedZmwRate;
  const postingRate = selectedCurrency === "ZMW" ? lockedJournalRate : transactionRate;
  const money = voucherMoney(selectedCurrency, postingRate);
  const totalDebit = journalEntries.reduce(
    (sum, entry) => sum + (entry.type === "DR" ? parseFloat(entry.amount) || 0 : 0),
    0
  );
  const totalCredit = journalEntries.reduce(
    (sum, entry) => sum + (entry.type === "CR" ? parseFloat(entry.amount) || 0 : 0),
    0
  );

  const {
    hasDraft: hasJournalDraft,
    draftAge: journalDraftAge,
    draft: journalDraft,
    scheduleSave: scheduleJournalSave,
    discardDraft: discardJournalDraft,
  } = useFormDraft({
    entityType: "voucher-journal",
    mode: isFactoryMode ? "factory" : "erp",
    companyId: selectedCompany?.id ?? null,
    enabled: !voucherIdToEdit,
  });
  // A change subscription, not a render-time watch(): typing in one journal row
  // must not re-render every row just to feed the draft autosave.
  useEffect(() => {
    if (voucherIdToEdit) return;
    scheduleJournalSave(draftWithCurrency(journalForm.getValues(), selectedCurrency));
    const subscription = journalForm.watch(() =>
      scheduleJournalSave(draftWithCurrency(journalForm.getValues(), selectedCurrency))
    );
    return () => subscription.unsubscribe();
  }, [journalForm, scheduleJournalSave, voucherIdToEdit, selectedCurrency]);

  const [activeJournalRow, setActiveJournalRowState] = useState<number | null>(null);
  return {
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
    isPOS,
    journalDraft: draftData(journalDraft?.data, selectedCurrency),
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
    journalBalances: useJournalBalances({ sidebarAccounts, journalEntries, money, voucherToEdit }),
    suppliers,
    suppliersFetched,
    toast,
    totalCredit,
    totalDebit,
    transactionRate,
    voucherIdToEdit,
    voucherToEdit,
    waPendingPrompt,
  };
}
