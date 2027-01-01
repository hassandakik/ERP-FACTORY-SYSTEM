import { apiRequest } from "@/lib/queryClient";
import { base, type Intake } from "./useSackIntakeQueries";
import { API } from "@/lib/api/endpoints";
import { retailText } from "@/i18n/catalog/retail";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import { companyApiFamily } from "@/lib/frontendDataArchitecture";
type Context = {
  companyId: number;
  selected: number | null;
  active: boolean;
  canPostReceipt: boolean;
  canReverse: boolean;
  setError: (message: string) => void;
};
function useDiscardIntake({ companyId, selected, active, setError }: Context) {
  return useSaveAction({
    mutationFn: async (record: Intake) => {
      if (!active) throw new Error(retailText("retail.companyChangedReopenSack"));
      return (
        await apiRequest("POST", `${base}/${record.operationId}/discard`, { expectedVersion: record.version })
      ).json();
    },
    invalidate: [
      ["retail-sack-intakes", companyId],
      ["retail-sack-intake-detail", companyId, selected],
      ["retail-sack-reservations", companyId],
    ],
    onSaved: () => setError(""),
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
}
function useConfirmIntake({ companyId, selected, canPostReceipt, setError }: Context) {
  return useSaveAction<Intake, { record: Intake; mode: "receive" | "book" | "adopt" }>({
    mutationFn: async ({ record, mode }) => {
      if (!canPostReceipt) throw new Error(retailText("retail.receiptPostingIsUnavailable"));
      return (
        await apiRequest("POST", `${base}/${record.operationId}/confirm`, {
          expectedVersion: record.version,
          ...(mode === "book"
            ? { bookSourcePayable: true }
            : mode === "adopt"
              ? { confirmExistingPayable: true, adoptPayableVoucherId: record.existingPayableVoucherId }
              : { confirmNewPayable: true }),
        })
      ).json();
    },
    invalidate: [
      ["retail-sack-intakes", companyId],
      ["retail-sack-intake-detail", companyId, selected],
      [API.suppliers.list.path],
      companyApiFamily(API.daybook.root.path, companyId),
      companyApiFamily(API.vouchers.root.path, companyId),
    ],
    onSaved: () => setError(""),
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
}
function useReverseIntake({ companyId, selected, canReverse, setError }: Context) {
  return useSaveAction<Intake, { record: Intake; reason: string; restore?: boolean }>({
    mutationFn: async ({ record, reason, restore }) => {
      const reversible = validReversalStatus(record, restore);
      if (!canReverse || !reversible || record.receiptKind !== "external" || !record.reversalAvailable)
        throw Error(retailText("retail.sackReversalIsUnavailable"));
      return (
        await apiRequest("POST", `${base}/${record.operationId}/reverse`, {
          expectedVersion: record.version,
          reason,
          confirmSupplierCredit: true,
          ...(restore ? { action: "restore" } : {}),
          ...(record.status === "submitted" ? { confirmStockRemoval: true } : {}),
        })
      ).json();
    },
    onAccepted: () => setError(""),
    invalidate: [
      ["retail-sack-intakes", companyId],
      ["retail-sack-intake-detail", companyId, selected],
      ["retail-inventory-reconciliation", companyId],
      ["retail-sack-location-inventory", companyId],
      ["retail-sack-location-options", companyId],
      ["retail-sack-offload-preview", companyId],
      ["retail-sack-offload-history", companyId],
      ["retail-products"],
      ["retail-catalog-navigation"],
      ["retail-catalog-facets"],
      ["retail-pos-items"],
      [API.suppliers.list.path],
      companyApiFamily(API.daybook.root.path, companyId),
      companyApiFamily(API.vouchers.root.path, companyId),
    ],
    waitForRefresh: true,
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
}
export function useSackIntakePosting(context: Context) {
  const discard = useDiscardIntake(context);
  const confirm = useConfirmIntake(context);
  const reverse = useReverseIntake(context);
  return { discard, confirm, reverse };
}

function validReversalStatus(record: Intake, restore?: boolean) {
  if (restore)
    return record.status === "reversed" && record.reversedFromStatus === "pending" && !record.contents?.length;
  return record.status === "pending" || record.status === "submitted";
}
