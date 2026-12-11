import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { base, type Intake } from "./useSackIntakeQueries";
import { API } from "@/lib/api/endpoints";
type Context = {
  companyId: number;
  selected: number | null;
  active: boolean;
  canPostReceipt: boolean;
  canReverse: boolean;
  setError: (message: string) => void;
};
function useDiscardIntake({ companyId, selected, active, setError }: Context) {
  return useMutation({
    mutationFn: async (record: Intake) => {
      if (!active) throw new Error("Company changed; reopen Sack Management");
      return (
        await apiRequest("POST", `${base}/${record.operationId}/discard`, { expectedVersion: record.version })
      ).json();
    },
    onSuccess: () => {
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] });
      void queryClient.invalidateQueries({ queryKey: ["retail-sack-intake-detail", companyId, selected] });
      void queryClient.invalidateQueries({ queryKey: ["retail-sack-reservations", companyId] });
    },
    onError: (e) => setError(e.message),
  });
}
function useConfirmIntake({ companyId, selected, canPostReceipt, setError }: Context) {
  return useMutation<Intake, Error, { record: Intake; mode: "receive" | "book" | "adopt" }>({
    mutationFn: async ({ record, mode }) => {
      if (!canPostReceipt) throw new Error("Receipt posting is unavailable");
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
    onSuccess: () => {
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] });
      void queryClient.invalidateQueries({ queryKey: ["retail-sack-intake-detail", companyId, selected] });
      void queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] });
      void invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId);
      void invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId);
    },
    onError: (e) => setError(e.message),
  });
}
function useReverseIntake({ companyId, selected, canReverse, setError }: Context) {
  return useMutation<Intake, Error, { record: Intake; reason: string }>({
    mutationFn: async ({ record, reason }) => {
      const reversible = record.status === "pending" || record.status === "submitted";
      if (!canReverse || !reversible || record.receiptKind !== "external" || !record.reversalAvailable)
        throw Error("Sack reversal is unavailable; reopen Sack Management");
      return (
        await apiRequest("POST", `${base}/${record.operationId}/reverse`, {
          expectedVersion: record.version,
          reason,
          confirmSupplierCredit: true,
          ...(record.status === "submitted" ? { confirmStockRemoval: true } : {}),
        })
      ).json();
    },
    onSuccess: async () => {
      setError("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-sack-intake-detail", companyId, selected] }),
        queryClient.invalidateQueries({ queryKey: ["retail-inventory-reconciliation", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-sack-location-inventory", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-sack-location-options", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-sack-offload-preview", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-sack-offload-history", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
        queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] }),
        invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId),
        invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId),
      ]);
    },
    onError: (e) => setError(e.message),
  });
}
export function useSackIntakePosting(context: Context) {
  const discard = useDiscardIntake(context);
  const confirm = useConfirmIntake(context);
  const reverse = useReverseIntake(context);
  return { discard, confirm, reverse };
}
