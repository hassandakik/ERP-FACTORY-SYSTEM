// Extracted from ./useFactoryPendingInvoiceVerifyModel.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { keyStartsWith } from "@/lib/queryClient";
import { useFactoryPendingInvoiceVerifyData } from "./useFactoryPendingInvoiceVerifyData";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

function repricedBalesDescription(data: { updated?: number; repriced?: number; skippedPosted?: number } | undefined) {
  const updated = data?.updated ?? data?.repriced ?? 0;
  return (
    factorySalesText("factory-sales.baleSUpdated", { count: updated }) +
    (data?.skippedPosted
      ? `; ${factorySalesText("factory-sales.protectedDispatchBaleSSkipped", { count: data.skippedPosted })}`
      : "")
  );
}

/** The message after bales were linked back: how many, and the first few that were not found. */
function recoveredBalesMessage(data: { message: string; linked: number; notFound: string[] }) {
  return {
    title: factorySalesText("factory-sales.baleSRecovered", { linked: String(data.linked) }),
    description:
      data.notFound.length > 0
        ? factorySalesText("factory-sales.notFound", {
            notFound: String(data.notFound.slice(0, 5).join(", ")),
            value: String(
              data.notFound.length > 5
                ? ` ${factorySalesText("factory-sales.more", { value: String(data.notFound.length - 5) })}`
                : ""
            ),
          })
        : data.message,
  };
}

interface RepricedOrder {
  repriced?: number;
  retainedPerKg?: number;
  unmatched?: number;
  skippedPosted?: number;
}

function proformaPricesMessage(data: RepricedOrder | undefined, saved: boolean, t: typeof factorySalesText) {
  const repriced = data?.repriced ?? 0;
  return {
    title: saved ? t("factory-sales.savedAgreedPricesApplied2") : t("factory-sales.proformaPricesApplied"),
    description:
      factorySalesText("factory-sales.balesRepriced", { count: repriced }) +
      (saved && data?.retainedPerKg
        ? `; ${factorySalesText("factory-sales.perKgBaleSRetained", { count: data.retainedPerKg })}`
        : "") +
      (saved && data?.unmatched
        ? `; ${factorySalesText("factory-sales.baleSWithoutASaved", { count: data.unmatched })}`
        : "") +
      (data?.skippedPosted
        ? `; ${factorySalesText("factory-sales.protectedDispatchBaleSSkipped", { count: data.skippedPosted })}`
        : ""),
  };
}

export function useFactoryPendingInvoiceVerifyMutations({
  addChargeMutation,
  chargeAmount,
  chargeLedgerAccountId,
  chargeName,
  chargeType,
  modeApiRequest,
  navigate,
  orderId,
  setFinalizePreview,
  setPendingFinalizeData,
  setPreviewLoading,
  setRecoverInput,
  setSelectedProformaId,
  setShowFinalizePreview,
  setShowFixBalesDialog,
  setShowPriceWarning,
  setShowProformaDialog,
  setShowRecoverDialog,
  setUnpricedItems,
  toast,
  verification,
}: Pick<
  Awaited<ReturnType<typeof useFactoryPendingInvoiceVerifyData>>,
  | "addChargeMutation"
  | "chargeAmount"
  | "chargeLedgerAccountId"
  | "chargeName"
  | "chargeType"
  | "modeApiRequest"
  | "navigate"
  | "orderId"
  | "setFinalizePreview"
  | "setPendingFinalizeData"
  | "setPreviewLoading"
  | "setRecoverInput"
  | "setSelectedProformaId"
  | "setShowFinalizePreview"
  | "setShowFixBalesDialog"
  | "setShowPriceWarning"
  | "setShowProformaDialog"
  | "setShowRecoverDialog"
  | "setUnpricedItems"
  | "toast"
  | "verification"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const removeChargeMutation = useSaveAction({
    mutationFn: async (chargeId: number) => {
      await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}/charges/${chargeId}`);
    },
    invalidate: [[API.factory.customerOrders.path, orderId]],
    success: factorySalesText("factory-sales.chargeRemoved"),
    errorTitle: t("factory-sales.deleteFailed"),
  });

  const finalizeMutation = useSaveAction({
    mutationFn: async (txDate?: string) => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/finalize`, { txDate });
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }, [API.factory.customers.path]],
    success: { title: t("factory-sales.invoiceFinalized"), description: t("factory-sales.invoiceHasBeenCreated") },
    onSaved: () => navigate(`/factory/sales/invoices/${orderId}`),
    errorTitle: t("factory-sales.finalizeFailed"),
  });

  const forceSyncMutation = useSaveAction({
    mutationFn: async () => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/force-sync-bale-status`);
    },
    invalidate: [
      [API.factory.customerOrders.path, orderId],
      [API.factory.customerOrders.path, orderId, "verification"],
    ],
    success: { title: t("factory-sales.balesFixed"), description: t("factory-sales.baleStatusesHaveBeen") },
    onSaved: () => setShowFixBalesDialog(false),
    errorTitle: t("factory-sales.fixFailed"),
  });

  const recoverBalesMutation = useSaveAction({
    mutationFn: async (baleReferences: string[]) => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/recover-bales`, {
        baleReferences,
      });
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: recoveredBalesMessage,
    onSaved: () => {
      setShowRecoverDialog(false);
      setRecoverInput("");
    },
    errorTitle: t("factory-sales.recoveryFailed"),
  });

  const autoRecoverMutation = useSaveAction({
    mutationFn: async () => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/auto-recover-bales`, {});
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: (data: {
      message: string;
      linked: number;
      summary: { articleCode: string; linked: number; needed: number }[];
    }) => ({
      title: t("factory-sales.baleSAutoLinked", { linked: String(data.linked) }),
      description: data.summary.map((s) => `${s.articleCode}: ${s.linked}/${s.needed}`).join(", "),
    }),
    onSaved: () => setShowRecoverDialog(false),
    errorTitle: t("factory-sales.autoRecoverFailed"),
  });

  const applyProformaMutation = useSaveAction({
    mutationFn: async (source: number | "saved-agreed") => {
      const body = source === "saved-agreed" ? { source } : { proformaId: source };
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/apply-proforma-prices`, body);
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: (data, source) => proformaPricesMessage(data, source === "saved-agreed", t),
    onSaved: () => {
      setShowProformaDialog(false);
      setSelectedProformaId("");
    },
    errorTitle: t("factory-sales.updateFailed"),
  });

  const applySellingPricesMutation = useSaveAction({
    mutationFn: async () => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/reprice`, {});
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: (data) => ({
      title: t("factory-sales.sellingPricesApplied"),
      description: repricedBalesDescription(data),
    }),
    errorTitle: t("factory-sales.updateFailed"),
  });

  const fetchFinalizePreview = async () => {
    setPreviewLoading(true);
    try {
      const res = await fetch(`/api/factory/customer-orders/${orderId}/finalize-preview`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-sales.failedToFetchPreview"));
      const data = await res.json();

      // Check for items with no price set — use totalPrice as the source of truth
      // (pricePerBale can be "0" for per-kg items even when they DO have a price)
      const zeroPrice = (verification?.loadedItems ?? []).filter((item) => {
        const totalPrice = item.totalPrice ?? 0;
        const priceKg = item.pricePerKg ?? 0;
        // Also estimate per-kg total in case bales were loaded before repricing
        const estimatedTotal =
          item.pricingMode === "per_kg" && priceKg > 0 && item.totalWeight > 0 ? priceKg * item.totalWeight : 0;
        return totalPrice === 0 && estimatedTotal === 0;
      });

      if (zeroPrice.length > 0) {
        setUnpricedItems(zeroPrice.map((item) => item.productName));
        setPendingFinalizeData(data);
        setShowPriceWarning(true);
      } else {
        setFinalizePreview(data);
        setShowFinalizePreview(true);
      }
    } catch (error) {
      toast({
        title: t("factory-sales.previewFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAddCharge = () => {
    if (!chargeAmount || !orderId) return;
    const name = chargeType === "FREIGHT" ? "Freight" : chargeName.trim();
    if (!name) return;
    addChargeMutation.mutate({
      name,
      amount: parseFloat(chargeAmount),
      chargeType,
      ledgerAccountId: chargeLedgerAccountId ? parseInt(chargeLedgerAccountId) : undefined,
    });
  };
  return {
    applyProformaMutation,
    applySellingPricesMutation,
    autoRecoverMutation,
    fetchFinalizePreview,
    finalizeMutation,
    forceSyncMutation,
    handleAddCharge,
    recoverBalesMutation,
    removeChargeMutation,
  };
}
