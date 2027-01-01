// Extracted from ./useFactoryInvoiceDetailModel.tsx to keep that module under the source-size cap.
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import type { ClientErrorLike } from "@/lib/clientError";
import { ToastAction } from "@/components/ui/toast";
import { tripPath } from "../loading-dispatch/FactoryLoadingDispatchTripEditor";
import { Badge } from "@/components/ui/badge";
import { invalidateCustomerBalances, keyStartsWith } from "@/lib/queryClient";
import { useFactoryInvoiceDetailState } from "./useFactoryInvoiceDetailState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { isHandledGlobally } from "@/lib/saveErrorToast";

export function useFactoryInvoiceDetailOrderMutations({
  assertCanChange,
  modeApiRequest,
  navigate,
  order,
  orderId,
  setEditingArticleCode,
  setSelectedProformaId,
  setShowProformaDialog,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryInvoiceDetailState>>,
  | "assertCanChange"
  | "modeApiRequest"
  | "navigate"
  | "order"
  | "orderId"
  | "setEditingArticleCode"
  | "setSelectedProformaId"
  | "setShowProformaDialog"
  | "toast"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const getStatusBadge = createGetStatusBadge({ t });

  const deleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      assertCanChange();
      const res = await modeApiRequest("DELETE", `/api/factory/customer-orders/${id}`);
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: { title: t("factory-sales.deleted"), description: t("factory-sales.invoiceDeletedSuccessfully") },
    onSaved: () => {
      invalidateCustomerBalances(order?.customerId ?? undefined);
      navigate("/factory/invoicing?tab=invoices");
    },
    errorTitle: t("factory-sales.deleteFailed"),
  });

  const showPriceUpdateError = (error: ClientErrorLike) => {
    if (error?._handledGlobally) return;
    if (error.code === "POSTED_DISPATCH_LOCK" && order) {
      toast({
        title: t("factory-sales.tripAccountingAlreadyPosted"),
        description: t("factory-sales.ifPricesAreCorrect"),
        variant: "destructive",
        action: (
          <ToastAction
            altText={factorySalesText("factory-sales.openTheLoadingDispatchPage")}
            onClick={() => navigate(tripPath(order.id))}
          >
            {t("factory-sales.openDispatch")}
          </ToastAction>
        ),
      });
      return;
    }
    toast({ title: t("factory-sales.updateFailed"), description: error.message, variant: "destructive" });
  };

  const repriceMutation = useSaveAction({
    mutationFn: async () => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/reprice`);
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: (data) => repriceMessage(data, t),
    errorTitle: shownOnScreen,
    onFailed: showPriceUpdateError,
  });

  const repriceArticleMutation = useSaveAction({
    mutationFn: async ({ articleCode, pricePerBale }: { articleCode: string; pricePerBale: number }) => {
      assertCanChange();
      const res = await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/bales/reprice-article`, {
        articleCode,
        pricePerBale,
      });
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: (data) => ({
      title: t("factory-sales.priceUpdated"),
      description: data?.skippedPosted
        ? t("factory-sales.baleSUpdatedProtected", {
            repriced: String(data.repriced),
            skippedPosted: String(data.skippedPosted),
          })
        : t("factory-sales.allBalesForThis"),
    }),
    onSaved: () => setEditingArticleCode(null),
    errorTitle: shownOnScreen,
    onFailed: (error) => {
      if (isHandledGlobally(error)) return;
      showPriceUpdateError(error);
      setEditingArticleCode(null);
    },
  });

  const unfinalizeMutation = useSaveAction({
    mutationFn: async () => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/unfinalize`);
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: {
      title: t("factory-sales.invoiceRevertedSuccessfully"),
      description: t("factory-sales.theOriginalWorkflowStage"),
    },
    onSaved: () => invalidateCustomerBalances(order?.customerId ?? undefined),
    errorTitle: t("factory-sales.cannotRevert2"),
  });

  const applyProformaMutation = useSaveAction({
    mutationFn: async (proformaId: number) => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/apply-proforma-prices`, {
        proformaId,
      });
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: (data) => proformaPricesMessage(data, t),
    onSaved: () => {
      setShowProformaDialog(false);
      setSelectedProformaId("");
    },
    errorTitle: shownOnScreen,
    onFailed: showPriceUpdateError,
  });
  return {
    applyProformaMutation,
    deleteMutation,
    getStatusBadge,
    repriceArticleMutation,
    repriceMutation,
    unfinalizeMutation,
  };
}

function createGetStatusBadge({ t }: { t: typeof factorySalesText }) {
  return (status: string) => {
    switch (status) {
      case "DRAFT":
        return (
          <Badge variant="secondary" data-testid="badge-status-draft">
            {t("factory-sales.draft")}
          </Badge>
        );
      case "LOADING":
        return (
          <Badge variant="info" data-testid="badge-status-loading">
            {t("factory-sales.loading2")}
          </Badge>
        );
      case "PENDING_VERIFICATION":
      case "VERIFIED":
        return (
          <Badge
            variant="outline"
            className="bg-success-soft text-success-soft-foreground border-success-soft-border"
            data-testid="badge-status-verified"
          >
            {t("factory-sales.verified")}
          </Badge>
        );
      case "FINALIZED":
        return (
          <Badge variant="default" data-testid="badge-status-finalized">
            {t("factory-sales.finalized")}
          </Badge>
        );
      case "CANCELLED":
        return (
          <Badge variant="destructive" data-testid="badge-status-cancelled">
            {t("factory-sales.cancelled2")}
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" data-testid="badge-status-unknown">
            {status}
          </Badge>
        );
    }
  };
}

type RepriceResult = { repriced?: number; skippedPosted?: number } | null | undefined;

function protectedBalesText(result: RepriceResult, t: typeof factorySalesText) {
  return t("factory-sales.baleSUpdatedProtected", {
    repriced: String(result?.repriced),
    skippedPosted: String(result?.skippedPosted),
  });
}

function repriceMessage(result: RepriceResult, t: typeof factorySalesText) {
  if (result?.skippedPosted) {
    return { title: t("factory-sales.pricesUpdated"), description: protectedBalesText(result, t) };
  }
  if (result?.repriced === 0) {
    return {
      title: t("factory-sales.pricesAlreadyCurrent"),
      description: t("factory-sales.allBalePricesAlready"),
    };
  }
  return {
    title: t("factory-sales.pricesUpdated"),
    description: t("factory-sales.updatedBaleSTo", { repriced: String(result?.repriced) }),
  };
}

function proformaPricesMessage(result: RepriceResult, t: typeof factorySalesText) {
  const repriced = result?.repriced ?? 0;
  if (result?.skippedPosted) {
    return {
      title: t("factory-sales.proformaPricesApplied"),
      description: protectedBalesText({ ...result, repriced }, t),
    };
  }
  if (repriced === 0) {
    return { title: t("factory-sales.noChanges"), description: t("factory-sales.allBalePricesAlready2") };
  }
  return {
    title: t("factory-sales.proformaPricesApplied"),
    description: t("factory-sales.updatedBaleS", { repriced: String(repriced) }),
  };
}
