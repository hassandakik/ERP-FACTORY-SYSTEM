// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { emptyRow, formatNum } from "./utils";
import type { useFactoryPosProductEntry } from "./useFactoryPosProductEntry";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { coldStartReadOnlyActive } from "@/lib/offline/coldStartState";
import { invalidateRefSacReports } from "../invalidateRefSacReports";

type FactoryPosEntry = Awaited<ReturnType<typeof useFactoryPosProductEntry>>;

export function useFactoryPosSaleMutations({
  ccPrefix,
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
}: Pick<
  FactoryPosEntry,
  | "currencyCode"
  | "customerName"
  | "editSaleData"
  | "editSaleId"
  | "expenseRows"
  | "ledgerAccounts"
  | "locationId"
  | "navigate"
  | "notes"
  | "refSacCheckoutGate"
  | "sales"
  | "selectedCompany"
  | "setCustomerName"
  | "setExpenseRows"
  | "setNotes"
  | "setPaymentType"
  | "setRows"
  | "setSavedSale"
  | "setSelectedCustomerId"
  | "setShowPrintDialog"
  | "setVoidId"
  | "toast"
  | "txDate"
> & {
  ccPrefix: string;
  total: number;
  totalWeight: number;
  validRows: FactoryPosEntry["rows"];
}) {
  const invalidateRefSacStock = () =>
    void queryClient.invalidateQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === "string" && query.queryKey[0].startsWith("/api/factory/master-bales"),
    });

  // ---- Mutations ----
  const saleMutation = useMutation({
    onSettled: () => refSacCheckoutGate.finishCheckout(),
    mutationFn: (data: unknown) => apiRequest("POST", "/api/factory/pos/sale", data),
    onSuccess: async (res) => {
      const data = await res.json();
      if (data.hasRefSacs) {
        invalidateRefSacStock();
        void invalidateRefSacReports();
      }
      queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory", locationId] });
      const snapshotExpenses = expenseRows
        .map((e) => ({
          ...e,
          accountName: (ledgerAccounts || []).find((a) => String(a.id) === e.accountId)?.name || e.accountId,
        }))
        .filter((e) => parseFloat(e.amount) > 0 && e.accountId);
      setSavedSale({
        ...data,
        cartRows: validRows,
        customerName,
        notes,
        currencyCode,
        total,
        totalWeight,
        expenses: snapshotExpenses,
        netTotal: total - snapshotExpenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0),
        txDate,
        companyName: selectedCompany?.name || "",
        paymentType: data.paymentType || "CASH",
        depositAmount: data.depositAmount || "0",
      });
      setRows([emptyRow()]);
      setExpenseRows([]);
      setCustomerName("");
      setPaymentType("CASH");
      setSelectedCustomerId("");
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["/api/factory/customers"] });
      toast({ title: "Sale recorded", description: `${data.saleNumber} – ${ccPrefix}${formatNum(total)}` });
      setShowPrintDialog(true);
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Sale failed", description: err.message || "Failed to create sale", variant: "destructive" });
    },
  });

  const editMutation = useMutation({
    onSettled: () => refSacCheckoutGate.finishCheckout(),
    mutationFn: (data: unknown) => apiRequest("PUT", `/api/factory/pos/sales/${editSaleId}`, data),
    onSuccess: async (res) => {
      const data = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales", editSaleId] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory", locationId] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/daybook"] });
      toast({ title: "Sale updated", description: `${data.saleNumber || editSaleData?.saleNumber} saved` });
      navigate("/factory/daybook");
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Update failed", description: err.message || "Failed to update sale", variant: "destructive" });
    },
  });

  const voidMutation = useMutation({
    mutationFn: (id: number) => {
      if (sales?.find((sale) => sale.id === id)?.hasRefSacs && (isKnownOffline() || coldStartReadOnlyActive())) {
        throw new Error("REF SAC sale reversals require the online factory database.");
      }
      return apiRequest("DELETE", `/api/factory/pos/sales/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory", locationId] });
      invalidateRefSacStock();
      void invalidateRefSacReports();
      setVoidId(null);
      toast({ title: "Sale voided" });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Void failed", description: err.message, variant: "destructive" });
    },
  });

  return { editMutation, saleMutation, voidMutation };
}
