import type { CartRow } from "@/pages/factory/factorypos/types";
import type { Dispatch, SetStateAction } from "react";
// Extracted from ./useFactoryPosModel.ts to keep that module under the source-size cap.
import { useReactToPrint } from "react-to-print";
import type { ExpenseRow } from "./types";
import { emptyRow } from "./utils";
import { useFactoryPosProductEntry } from "./useFactoryPosProductEntry";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { coldStartReadOnlyActive } from "@/lib/offline/coldStartState";
import { MAX_REF_SACS_PER_SALE } from "@shared/factoryRefSacPos";
import { useFactoryPosSaleMutations } from "./useFactoryPosSaleMutations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { formatMoneyWithCode, formatUsdReceipt } from "@/lib/moneyDisplay";

/** A receipt number: no minus sign, decimals only when there are some. */
function fmtPrint(n: number, prefix = "") {
  const fixed = Math.abs(n).toFixed(2);
  const clean = fixed.replace(/\.00$/, "");
  const parts = clean.split(".");
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const num = parts.join(".");
  return prefix ? prefix + "\u00A0" + num : num;
}

export function useFactoryPosSaleActions({
  cashAccountId,
  currencyCode,
  customerName,
  editSaleData,
  editSaleId,
  expenseRows,
  ledgerAccounts,
  locationId,
  mobileRowEditIdx,
  navigate,
  notes,
  paymentType,
  printRef,
  rows,
  refSacCheckoutGate,
  sales,
  selectedCompany,
  selectedCustomerId,
  setCustomerName,
  setExpenseRows,
  setMobileBrowseOpen,
  setMobileRowEditIdx,
  setMobileRowEditOpen,
  setNotes,
  setPaymentType,
  setRows,
  setSavedSale,
  setSelectedCustomerId,
  setShowPrintDialog,
  setVoidId,
  toast,
  txDate,
}: Pick<
  Awaited<ReturnType<typeof useFactoryPosProductEntry>>,
  | "cashAccountId"
  | "currencyCode"
  | "customerName"
  | "editSaleData"
  | "editSaleId"
  | "expenseRows"
  | "ledgerAccounts"
  | "locationId"
  | "mobileRowEditIdx"
  | "navigate"
  | "notes"
  | "paymentType"
  | "printRef"
  | "rows"
  | "refSacCheckoutGate"
  | "sales"
  | "selectedCompany"
  | "selectedCustomerId"
  | "setCustomerName"
  | "setExpenseRows"
  | "setMobileBrowseOpen"
  | "setMobileRowEditIdx"
  | "setMobileRowEditOpen"
  | "setNotes"
  | "setPaymentType"
  | "setRows"
  | "setSavedSale"
  | "setSelectedCustomerId"
  | "setShowPrintDialog"
  | "setVoidId"
  | "toast"
  | "txDate"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const updateRow = (idx: number, field: "quantity" | "unitPrice", value: string) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx || r.refSacReference) return r;
        if (field === "quantity") {
          const qty = parseInt(value) || 1;
          if (r.availableQty > 0 && qty > r.availableQty) {
            toast({
              title: t("factory-sales.notEnoughStock"),
              description: t("factory-sales.onlyAvailable2", { availableQty: String(r.availableQty) }),
              variant: "destructive",
            });
            return r;
          }
          return { ...r, quantity: Math.max(1, qty) };
        }
        return { ...r, unitPrice: parseFloat(value) || 0 };
      })
    );
  };

  const deleteRow = createDeleteRow({ setRows });

  const openMobileBrowse = () => {
    setMobileBrowseOpen(true);
  };

  const openMobileRowEdit = (idx: number) => {
    setMobileRowEditIdx(idx);
    setMobileRowEditOpen(true);
  };

  const validRows = rows.filter((r) => r.productId && r.quantity > 0);
  const total = validRows.reduce((s, r) => s + r.quantity * r.unitPrice, 0);
  const totalQty = validRows.reduce((s, r) => s + r.quantity, 0);
  const totalWeight = validRows.reduce((s, r) => s + r.quantity * r.weightPerBale, 0);
  const totalExpenseAmount = expenseRows.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
  const netTotal = total - totalExpenseAmount;
  const money = (amount: number) => formatMoneyWithCode(amount, currencyCode);

  // Expense row helpers
  const addExpenseRow = () =>
    setExpenseRows((prev) => [...prev, { id: String(Date.now()), accountId: "", description: "", amount: "" }]);
  const removeExpenseRow = (idx: number) => setExpenseRows((prev) => prev.filter((_, i) => i !== idx));
  const updateExpenseRow = (idx: number, field: keyof ExpenseRow, value: string) =>
    setExpenseRows((prev) => prev.map((e, i) => (i === idx ? { ...e, [field]: value } : e)));

  // ---- Print ----
  const fmtPrintAmt = (n: number) => (currencyCode === "USD" ? formatUsdReceipt(n) : fmtPrint(n, `${currencyCode} `));

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `FactoryPOS_${txDate}`,
    onAfterPrint: () => setShowPrintDialog(false),
  });
  // ---- Mutations ----
  const { saleMutation, editMutation, voidMutation } = useFactoryPosSaleMutations({
    money,
    currencyCode,
    customerName,
    editSaleData,
    editSaleId,
    expenseRows,
    ledgerAccounts,
    locationId,
    navigate,
    notes,
    refSacCheckoutGate,
    sales,
    selectedCompany,
    setCustomerName,
    setExpenseRows,
    setNotes,
    setPaymentType,
    setRows,
    setSavedSale,
    setSelectedCustomerId,
    setShowPrintDialog,
    setVoidId,
    toast,
    total,
    totalWeight,
    txDate,
    validRows,
  });
  const handleSubmit = () => {
    if (refSacCheckoutGate.pending) return toast({ title: t("factory-sales.waitForTheRef"), variant: "destructive" });
    const matchesRefSacCheckoutGate = () =>
      refSacCheckoutGate.checkoutLocked || saleMutation.isPending || editMutation.isPending;
    if (matchesRefSacCheckoutGate()) return;
    if (editSaleData?.hasRefSacs)
      return toast({
        title: t("factory-sales.reverseThisRefSac"),
        variant: "destructive",
      });
    if (!locationId) return toast({ title: t("factory-sales.selectALocation2"), variant: "destructive" });
    if (validRows.length === 0) return toast({ title: t("factory-sales.noItemsInSale"), variant: "destructive" });
    const refRows = validRows.filter((row) => row.refSacReference);
    if (refRows.length) {
      if (saleCurrency(editSaleId, currencyCode)) {
        return toast({ title: t("factory-sales.refSacsRequireA"), variant: "destructive" });
      }
      if (
        refRows.length > MAX_REF_SACS_PER_SALE ||
        refRows.some(
          (row) => row.refSacCompanyId !== selectedCompany?.id || String(row.refSacLocationId) !== locationId
        )
      ) {
        return toast({
          title: t("factory-sales.removeAndRescanRef"),
          variant: "destructive",
        });
      }
    }
    const validExpenses = expenseRows.filter((e) => parseFloat(e.amount) > 0 && e.accountId);
    if (totalExpenseAmount > total)
      return toast({ title: t("factory-sales.deductionsExceedSalesTotal"), variant: "destructive" });
    const matchesPaymentCreditSelectedCustomer = () => paymentType === "CREDIT" && !selectedCustomerId;
    if (matchesPaymentCreditSelectedCustomer()) {
      return toast({ title: t("factory-sales.selectACustomerFor"), variant: "destructive" });
    }
    const resolvePayload = () => ({
      ...(refRows.length ? { expectedCompanyId: selectedCompany?.id } : {}),
      locationId: parseInt(locationId),
      customerName: customerName || null,
      customerId: getCustomerId(paymentType, selectedCustomerId),
      paymentType,
      depositAmount: "0",
      notes: notes || null,
      txDate,
      currencyCode,
      cashAccountId: getCashAccountId(cashAccountId),
      items: validRows.map((r) => ({
        productId: r.productId,
        productName: r.productName,
        articleCode: r.articleCode,
        quantity: r.quantity,
        unitPrice: String(r.unitPrice),
        ...(r.refSacReference ? { refSacReference: r.refSacReference } : {}),
      })),
      expenses: validExpenses.map((e) => ({
        accountId: e.accountId,
        description: e.description,
        amount: e.amount,
      })),
    });
    const payload = resolvePayload();
    if (!refSacCheckoutGate.beginCheckout()) return;
    if (editSaleId) {
      editMutation.mutate(payload);
    } else {
      saleMutation.mutate(payload);
    }
  };
  // Mobile row being edited
  const mobileRow = mobileRowEditIdx !== null ? rows[mobileRowEditIdx] : null;
  return {
    addExpenseRow,
    money,
    deleteRow,
    editMutation,
    fmtPrint,
    fmtPrintAmt,
    handlePrint,
    handleSubmit,
    mobileRow,
    netTotal,
    openMobileBrowse,
    openMobileRowEdit,
    removeExpenseRow,
    saleMutation,
    total,
    totalExpenseAmount,
    totalQty,
    totalWeight,
    updateExpenseRow,
    updateRow,
    validRows,
    voidMutation,
  };
}

function getCustomerId(paymentType: "CASH" | "CREDIT", selectedCustomerId: string) {
  return paymentType === "CREDIT" && selectedCustomerId ? parseInt(selectedCustomerId) : null;
}

function saleCurrency(editSaleId: number | null, currencyCode: string) {
  return editSaleId || currencyCode !== "USD" || isKnownOffline() || coldStartReadOnlyActive();
}

function getCashAccountId(cashAccountId: string) {
  return cashAccountId ? parseInt(cashAccountId) : null;
}

function createDeleteRow({ setRows }: { setRows: Dispatch<SetStateAction<CartRow[]>> }) {
  return (idx: number) => {
    setRows((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) return [emptyRow()];
      return next;
    });
  };
}
