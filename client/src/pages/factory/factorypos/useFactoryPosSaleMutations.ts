// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import type { useFactoryPosProductEntry } from "./useFactoryPosProductEntry";
import { useFactoryPosCreateSaleMutation } from "./useFactoryPosCreateSaleMutation";
import { useFactoryPosEditSaleMutation, useFactoryPosVoidSaleMutation } from "./useFactoryPosEditVoidMutations";

type FactoryPosEntry = Awaited<ReturnType<typeof useFactoryPosProductEntry>>;

export type FactoryPosSaleMutationParams = Pick<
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
  /** An amount in the sale's currency. */
  money: (amount: number) => string;
  total: number;
  totalWeight: number;
  validRows: FactoryPosEntry["rows"];
};

export function useFactoryPosSaleMutations(params: FactoryPosSaleMutationParams) {
  // ---- Mutations ----
  const saleMutation = useFactoryPosCreateSaleMutation(params);
  const editMutation = useFactoryPosEditSaleMutation(params);
  const voidMutation = useFactoryPosVoidSaleMutation(params);

  return { editMutation, saleMutation, voidMutation };
}
