// Extracted from ./useJournalFormModel.tsx to keep that module under the source-size cap.
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { format } from "date-fns";
import { useZmwVoucherRate } from "@/hooks/useZmwVoucherRate";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import { useFormDraft } from "@/hooks/useFormDraft";
import type { JournalFormData, JournalFormProps } from "./types";
import { journalFormSchema } from "./utils";
import { draftInCurrency, draftWithCurrency, voucherMoney } from "../voucherMoney";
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

type AccountLists = Pick<
  ReturnType<typeof useJournalFormSetup>,
  | "ledgerAccounts"
  | "bankAccounts"
  | "suppliers"
  | "supplierSearchResults"
  | "employees"
  | "fixedAssets"
  | "customers"
  | "customerSearchResults"
  | "factorySuppliersList"
>;

/** Every account a journal line can use, by name. */
function journalAccountOptions({
  ledgerAccounts,
  bankAccounts,
  suppliers,
  supplierSearchResults,
  employees,
  fixedAssets,
  customers,
  customerSearchResults,
  factorySuppliersList,
}: AccountLists): CombinedAccount[] {
  const accounts: CombinedAccount[] = [
    ...ledgerAccounts.map((account) => ({
      type: "ledger" as const,
      id: account.id,
      name: account.name,
      code: account.code,
    })),
    ...bankAccounts.map((account) => ({
      type: "bank" as const,
      id: account.id,
      name: account.bankName,
      code: account.accountNumber,
    })),
    ...suppliers.map((supplier) => ({
      type: "supplier" as const,
      id: supplier.id,
      name: supplier.legalName,
      code: supplier.code,
    })),
    ...supplierSearchResults
      .filter((supplier) => !suppliers.find((existing) => existing.id === supplier.id))
      .map((supplier) => ({
        type: "supplier" as const,
        id: supplier.id,
        name: supplier.legalName,
        code: supplier.code,
      })),
    ...employees.map((employee) => ({
      type: "employee" as const,
      id: employee.id,
      name: `${employee.firstName} ${employee.lastName}`,
      code: employee.code,
      openingBalance: employee.openingBalance,
    })),
    ...fixedAssets.map((asset) => ({
      type: "fixedAsset" as const,
      id: asset.id,
      name: asset.name,
      code: asset.code,
      openingBalance: asset.openingBalance,
    })),
    ...customers.map((customer) => ({
      type: "customer" as const,
      id: customer.id,
      name: customer.legalName,
      code: customer.code,
      openingBalance: customer.openingBalance,
    })),
    ...customerSearchResults
      .filter((customer) => !customers.find((existing) => existing.id === customer.id))
      .map((customer) => ({
        type: "customer" as const,
        id: customer.id,
        name: customer.legalName,
        code: customer.code,
      })),
    ...factorySuppliersList.map((supplier) => ({
      type: "factorySupplier" as const,
      id: supplier.id,
      name: supplier.name,
      code: String(supplier.id),
    })),
  ];
  return accounts.sort((left, right) => (left.name || "").localeCompare(right.name || ""));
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

  const restorableDraft =
    typeof journalDraft?.data === "object" && journalDraft.data
      ? draftInCurrency(journalDraft.data, selectedCurrency)
      : null;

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
    journalDraft: restorableDraft,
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
  };
}
