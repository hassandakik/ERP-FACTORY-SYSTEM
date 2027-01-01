// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import { apiRequest } from "@/lib/queryClient";
import { emptyRow, formatNum } from "./utils";
import { invalidateRefSacReports } from "../bales-hub/invalidateRefSacReports";
import { invalidateRefSacStock } from "./factoryPosRefSacInvalidation";
import type { FactoryPosSaleMutationParams } from "./useFactoryPosSaleMutations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { useSaveAction } from "@/hooks/use-save-action";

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
  const { ccPrefix, refSacCheckoutGate, total } = params;
  return useSaveAction({
    mutationFn: async (data: unknown): Promise<SaleResponse> => {
      const res = await apiRequest("POST", "/api/factory/pos/sale", data);
      return res.json();
    },
    invalidate: [["/api/factory/pos/sales"], ["/api/factory/location-inventory"], [API.factory.customers.path]],
    success: (data) => ({
      title: t("factory-sales.saleRecorded"),
      description: `${data.saleNumber} – ${ccPrefix}${formatNum(total)}`,
    }),
    onSaved: (data) => {
      if (data.hasRefSacs) {
        invalidateRefSacStock();
        void invalidateRefSacReports();
      }
      storeSavedSale(params, data);
      resetSaleForm(params);
      params.setShowPrintDialog(true);
      refSacCheckoutGate.finishCheckout();
    },
    errorTitle: t("factory-sales.saleFailed"),
    errorFallback: t("factory-sales.failedToCreateSale"),
    onFailed: () => refSacCheckoutGate.finishCheckout(),
  });
}
