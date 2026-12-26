// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { emptyRow, formatNum } from "./utils";
import { invalidateRefSacReports } from "../bales-hub/invalidateRefSacReports";
import { invalidateRefSacStock } from "./factoryPosRefSacInvalidation";
import type { FactoryPosSaleMutationParams } from "./useFactoryPosSaleMutations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type SaleResponse = Record<string, unknown> & {
  hasRefSacs?: boolean;
  saleNumber?: string;
  paymentType?: string;
  depositAmount?: string;
};

function snapshotSaleExpenses({ expenseRows, ledgerAccounts }: FactoryPosSaleMutationParams) {
  return expenseRows
    .map((e) => ({
      ...e,
      accountName: (ledgerAccounts || []).find((a) => String(a.id) === e.accountId)?.name || e.accountId,
    }))
    .filter((e) => parseFloat(e.amount) > 0 && e.accountId);
}

function storeSavedSale(params: FactoryPosSaleMutationParams, data: SaleResponse) {
  const { validRows, customerName, notes, currencyCode, total, totalWeight, txDate, selectedCompany } = params;
  const snapshotExpenses = snapshotSaleExpenses(params);
  params.setSavedSale({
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
}

function resetSaleForm(params: FactoryPosSaleMutationParams) {
  params.setRows([emptyRow()]);
  params.setExpenseRows([]);
  params.setCustomerName("");
  params.setPaymentType("CASH");
  params.setSelectedCustomerId("");
  params.setNotes("");
}

export function useFactoryPosCreateSaleMutation(params: FactoryPosSaleMutationParams) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix, refSacCheckoutGate, toast, total } = params;
  return useMutation({
    onSettled: () => refSacCheckoutGate.finishCheckout(),
    mutationFn: (data: unknown) => apiRequest("POST", "/api/factory/pos/sale", data),
    onSuccess: async (res) => {
      const data: SaleResponse = await res.json();
      if (data.hasRefSacs) {
        invalidateRefSacStock();
        void invalidateRefSacReports();
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory"] });
      storeSavedSale(params, data);
      resetSaleForm(params);
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      toast({
        title: t("factory-sales.saleRecorded"),
        description: `${data.saleNumber} – ${ccPrefix}${formatNum(total)}`,
      });
      params.setShowPrintDialog(true);
    },
    onError: (err: ClientErrorLike) => {
      toast({
        title: t("factory-sales.saleFailed"),
        description: err.message || t("factory-sales.failedToCreateSale"),
        variant: "destructive",
      });
    },
  });
}
