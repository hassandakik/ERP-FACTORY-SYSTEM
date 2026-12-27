// Extracted from ./useJournalFormModel.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useEffect, useMemo, useRef, useState } from "react";
import { parseDateLocal } from "@/components/vouchers/PrintTemplate";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { JournalFormData, JournalVoucherEntry, JournalVoucherToEdit } from "./types";
import { balanceAfterLines, typedAmount, typedEntries } from "../voucherMoney";
import { postedVoucherEffect } from "../postedVoucherEffect";
import { emptyJournal, useJournalFormState } from "./useJournalFormState";
import { rememberHydratedVoucherVersion } from "@/lib/voucherEditVersion";

export function useJournalAccountSidebar({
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
  journalEntries,
  journalForm,
  ledgerAccounts,
  ledgerAccountsFetched,
  money,
  setActiveJournalRowState,
  setJournalEffectiveDate,
  setLiveAccountSearch,
  setTransactionRate,
  sidebarAccounts,
  suppliers,
  suppliersFetched,
  voucherToEdit,
}: Pick<
  Awaited<ReturnType<typeof useJournalFormState>>,
  | "activeJournalRow"
  | "allAccounts"
  | "bankAccounts"
  | "bankAccountsFetched"
  | "customers"
  | "customersFetched"
  | "employees"
  | "factorySuppliersList"
  | "fixedAssets"
  | "hydratedVoucherIdRef"
  | "journalEntries"
  | "journalForm"
  | "ledgerAccounts"
  | "ledgerAccountsFetched"
  | "money"
  | "setActiveJournalRowState"
  | "setJournalEffectiveDate"
  | "setLiveAccountSearch"
  | "setTransactionRate"
  | "sidebarAccounts"
  | "suppliers"
  | "suppliersFetched"
  | "voucherToEdit"
>) {
  const [showAccountSidebar, setShowAccountSidebar] = useState(false);
  const [journalAccountSearchTerm, setJournalAccountSearchTermState] = useState("");
  const [journalAccountHighlightedIndex, setJournalAccountHighlightedIndex] = useState(0);
  const journalSidebarRef = useRef<HTMLDivElement>(null);
  const [showCreateAccountModal, setShowCreateAccountModal] = useState(false);
  const [createAccountContext, setCreateAccountContext] = useState<{
    tab: "payment" | "receipt" | "journal";
    rowIndex?: number;
  } | null>(null);

  const isJournalAccountSearchFocused = () => {
    if (typeof document === "undefined") return false;
    const activeElement = document.activeElement as HTMLElement | null;
    const testId = activeElement?.getAttribute("data-testid") || "";
    return (
      testId === "input-journal-sidebar-search" ||
      testId.startsWith("input-journal-account-") ||
      testId.startsWith("input-journal-account-mobile-")
    );
  };

  // Journal row inputs still have legacy delayed blur callbacks. Guard the shared state
  // so an old 200ms blur cannot clear a newly focused row/sidebar search.
  const setActiveJournalRow = (nextRow: number | null) => {
    if (nextRow === null && isJournalAccountSearchFocused()) return;
    setJournalAccountSearchTermState("");
    if (nextRow !== null) setJournalAccountHighlightedIndex(0);
    setActiveJournalRowState(nextRow);
  };

  useEffect(() => setLiveAccountSearch(journalAccountSearchTerm), [journalAccountSearchTerm, setLiveAccountSearch]);
  const filteredJournalAccounts = useMemo(() => {
    if (!journalAccountSearchTerm.trim()) return allAccounts;
    return allAccounts.filter((account) => searchAny(journalAccountSearchTerm, account.name));
  }, [allAccounts, journalAccountSearchTerm]);

  useEffect(() => {
    setJournalAccountHighlightedIndex((previous) => {
      if (filteredJournalAccounts.length === 0) return 0;
      return Math.min(previous, filteredJournalAccounts.length - 1);
    });
  }, [filteredJournalAccounts.length]);

  useEffect(() => {
    const sidebar = journalSidebarRef.current;
    if (!sidebar || activeJournalRow === null || filteredJournalAccounts.length === 0) return;
    const option = sidebar.querySelector(
      `[data-testid="journal-account-option-${journalAccountHighlightedIndex}"]`
    ) as HTMLElement | null;
    if (!option) return;

    const optionTop = option.offsetTop;
    const optionBottom = optionTop + option.offsetHeight;
    const visibleTop = sidebar.scrollTop;
    const visibleBottom = visibleTop + sidebar.clientHeight;
    if (optionTop < visibleTop) sidebar.scrollTop = optionTop;
    else if (optionBottom > visibleBottom) sidebar.scrollTop = optionBottom - sidebar.clientHeight;
  }, [journalAccountHighlightedIndex, filteredJournalAccounts.length, activeJournalRow]);

  const focusVisibleJournalInput = (testIds: string[], select = false, delay = 50) => {
    setTimeout(() => {
      if (typeof document === "undefined") return;
      const candidates = testIds.flatMap(
        (testId) => Array.from(document.querySelectorAll(`[data-testid="${testId}"]`)) as HTMLInputElement[]
      );
      const input = candidates.find((candidate) => candidate.offsetParent !== null) || candidates[0];
      input?.focus();
      if (select) input?.select();
    }, delay);
  };

  const handleJournalAccountSelect = (account: CombinedAccount) => {
    if (activeJournalRow === null) return;
    const rowIndex = activeJournalRow;
    journalForm.setValue(`entries.${rowIndex}.accountType`, account.type);
    journalForm.setValue(`entries.${rowIndex}.accountId`, account.id);
    journalForm.setValue(`entries.${rowIndex}.accountName`, account.name);
    setJournalAccountSearchTermState("");
    setJournalAccountHighlightedIndex(0);
    setShowAccountSidebar(false);
    setActiveJournalRowState(null);
    focusVisibleJournalInput([`input-journal-amount-${rowIndex}`, `input-journal-amount-mobile-${rowIndex}`], true);
  };

  // Undefined until the balances load, or for an account the server lists none for: never a false zero.
  const getAccountBalance = (accountType: string, accountId: number): number | undefined =>
    sidebarAccounts.find((account) => account.type === accountType && account.id === accountId)?.balance;

  const posted = useMemo(() => postedVoucherEffect(voucherToEdit), [voucherToEdit]);
  /** The balance of a line's account once the journal is saved, or undefined when it cannot be worked out. */
  const getNewBalance = (entry: JournalFormData["entries"][number] | undefined): number | undefined => {
    if (!entry || entry.accountId <= 0) return undefined;
    const { accountType, accountId } = entry;
    const balance = getAccountBalance(accountType, accountId);
    if (balance === undefined) return undefined;
    const lines = journalEntries.filter((line) => line.accountType === accountType && line.accountId === accountId);
    const after = balanceAfterLines(balance - posted(accountType, accountId), lines, money);
    return Number.isFinite(after) ? after : undefined;
  };

  const handleJournalTypeChange = (index: number, newType: "DR" | "CR") => {
    const currentEntries = journalForm.getValues("entries");
    const currentAmount = parseFloat(currentEntries[index]?.amount || "0");
    journalForm.setValue(`entries.${index}.type`, newType);
    if (newType === "CR") {
      const updated = currentEntries.map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, type: newType } : entry
      );
      const debits = updated.reduce((sum, entry) => sum + (entry.type === "DR" ? parseFloat(entry.amount) || 0 : 0), 0);
      const otherCredits = updated.reduce(
        (sum, entry, entryIndex) =>
          entryIndex !== index && entry.type === "CR" ? sum + (parseFloat(entry.amount) || 0) : sum,
        0
      );
      const remaining = debits - otherCredits;
      if (currentAmount === 0 && remaining > 0) {
        journalForm.setValue(`entries.${index}.amount`, String(Math.round(remaining * 100) / 100));
      }
    }
    focusVisibleJournalInput([`input-journal-account-${index}`, `input-journal-account-mobile-${index}`], false);
  };

  useEffect(() => {
    const entries = journalLines(voucherToEdit);
    if (!voucherToEdit || !entries.length) return;
    if (hydratedVoucherIdRef.current === voucherToEdit.id) return;
    if (!ledgerAccountsFetched || !bankAccountsFetched) return;
    if (entries.some((entry) => entry.factorySupplierId) && factorySuppliersList.length === 0) return;
    if (entries.some((entry) => entry.supplierId) && !suppliersFetched) return;
    if (entries.some((entry) => entry.customerId) && !customersFetched) return;

    const resolveAccount = (entry: JournalVoucherEntry) => {
      if (entry.bankAccountId) {
        const accountId = entry.bankAccountId;
        return account("bank", accountId, bankAccounts.find((account) => account.id === accountId)?.bankName);
      }
      if (entry.ledgerAccountId) {
        const accountId = entry.ledgerAccountId;
        return account("ledger", accountId, ledgerAccounts.find((account) => account.id === accountId)?.name);
      }
      if (entry.supplierId) {
        const accountId = entry.supplierId;
        return account("supplier", accountId, suppliers.find((supplier) => supplier.id === accountId)?.legalName);
      }
      if (entry.factorySupplierId) {
        const accountId = entry.factorySupplierId;
        return account(
          "factorySupplier",
          accountId,
          factorySuppliersList.find((supplier) => supplier.id === accountId)?.name
        );
      }
      if (entry.employeeId) {
        const accountId = entry.employeeId;
        const employee = employees.find((candidate) => candidate.id === accountId);
        return account("employee", accountId, employee ? `${employee.firstName} ${employee.lastName}` : undefined);
      }
      if (entry.fixedAssetId) {
        const accountId = entry.fixedAssetId;
        return account("fixedAsset", accountId, fixedAssets.find((asset) => asset.id === accountId)?.name);
      }
      if (entry.customerId) {
        const accountId = entry.customerId;
        return account("customer", accountId, customers.find((customer) => customer.id === accountId)?.legalName);
      }
      return account("ledger", 0);
    };
    const formEntries = entries.map((entry) => ({ ...resolveAccount(entry), ...typedLine(entry, voucherToEdit) }));
    if (formEntries.some((entry) => entry.accountId > 0 && entry.accountName === "")) return;
    const buildResetInput = () => ({
      voucherDate: parseDateLocal(voucherToEdit.voucherDate),
      entries: formEntries.length ? formEntries : emptyJournal().entries,
      notes: voucherToEdit.description ?? voucherToEdit.notes ?? "",
      optional: voucherToEdit.optional || false,
    });
    journalForm.reset(buildResetInput());
    setJournalEffectiveDate(voucherToEdit.effectiveDate || "");
    setTransactionRate(Number(voucherToEdit.exchangeRate) || null);
    hydratedVoucherIdRef.current = voucherToEdit.id;
    rememberHydratedVoucherVersion(voucherToEdit);
  }, [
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
    journalForm,
    hydratedVoucherIdRef,
    setJournalEffectiveDate,
    setTransactionRate,
  ]);
  return {
    createAccountContext,
    filteredJournalAccounts,
    focusVisibleJournalInput,
    getAccountBalance,
    getNewBalance,
    handleJournalAccountSelect,
    handleJournalTypeChange,
    journalAccountHighlightedIndex,
    journalAccountSearchTerm,
    journalSidebarRef,
    setActiveJournalRow,
    setCreateAccountContext,
    setJournalAccountHighlightedIndex,
    setJournalAccountSearchTerm: setJournalAccountSearchTermState,
    setJournalAccountSearchTermState,
    setShowAccountSidebar,
    setShowCreateAccountModal,
    showAccountSidebar,
    showCreateAccountModal,
  };
}

/** The lines someone typed on a journal opened for editing. */
function journalLines(voucher: JournalVoucherToEdit | null | undefined): JournalVoucherEntry[] {
  return voucher?.voucherType === "Journal" ? typedEntries(voucher, voucher.entries ?? []) : [];
}

/** The side and amount of a saved line as they were typed. */
function typedLine(entry: JournalVoucherEntry, voucher: JournalVoucherToEdit) {
  const debit = parseFloat(typedAmount(entry, "debit", voucher)) || 0;
  const amount = debit > 0 ? debit : parseFloat(typedAmount(entry, "credit", voucher)) || 0;
  return {
    type: debit > 0 ? ("DR" as const) : ("CR" as const),
    amount: String(amount),
    narration: entry.narration || "",
  };
}

type EntryAccountType = "bank" | "ledger" | "supplier" | "factorySupplier" | "employee" | "fixedAsset" | "customer";

const account = (accountType: EntryAccountType, accountId: number, accountName = "") => ({
  accountType,
  accountId,
  accountName,
});
