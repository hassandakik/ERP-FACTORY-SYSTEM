// Extracted from ./useFactoryInvoiceDetailModel.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { ToastAction } from "@/components/ui/toast";
import { tripPath } from "../loading-dispatch/FactoryLoadingDispatchTripEditor";
import { Badge } from "@/components/ui/badge";
import { invalidateCustomerBalances, keyStartsWith, queryClient } from "@/lib/queryClient";
import { useFactoryInvoiceDetailState } from "./useFactoryInvoiceDetailState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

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

  const repriceMutation = useMutation({
    mutationFn: async () => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/reprice`);
      return res.json();
    },
    onSuccess: (data) => {
      if (data?.skippedPosted) {
        toast({
          title: t("factory-sales.pricesUpdated"),
          description: t("factory-sales.baleSUpdatedProtected", {
            repriced: String(data.repriced),
            skippedPosted: String(data.skippedPosted),
          }),
        });
      } else if (data.repriced === 0) {
        toast({
          title: t("factory-sales.pricesAlreadyCurrent"),
          description: t("factory-sales.allBalePricesAlready"),
        });
      } else {
        toast({
          title: t("factory-sales.pricesUpdated"),
          description: t("factory-sales.updatedBaleSTo", { repriced: String(data.repriced) }),
        });
      }
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
    },
    onError: (error: ClientErrorLike) => {
      showPriceUpdateError(error);
    },
  });

  const repriceArticleMutation = useMutation({
    mutationFn: async ({ articleCode, pricePerBale }: { articleCode: string; pricePerBale: number }) => {
      assertCanChange();
      const res = await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/bales/reprice-article`, {
        articleCode,
        pricePerBale,
      });
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: t("factory-sales.priceUpdated"),
        description: data?.skippedPosted
          ? t("factory-sales.baleSUpdatedProtected", {
              repriced: String(data.repriced),
              skippedPosted: String(data.skippedPosted),
            })
          : t("factory-sales.allBalesForThis"),
      });
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      setEditingArticleCode(null);
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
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

  const applyProformaMutation = useMutation({
    mutationFn: async (proformaId: number) => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/apply-proforma-prices`, {
        proformaId,
      });
      return res.json();
    },
    onSuccess: (data) => {
      const repriced = data?.repriced ?? 0;
      if (data?.skippedPosted) {
        toast({
          title: t("factory-sales.proformaPricesApplied"),
          description: t("factory-sales.baleSUpdatedProtected", {
            repriced: String(repriced),
            skippedPosted: String(data.skippedPosted),
          }),
        });
      } else if (repriced === 0) {
        toast({
          title: t("factory-sales.noChanges"),
          description: t("factory-sales.allBalePricesAlready2"),
        });
      } else {
        toast({
          title: t("factory-sales.proformaPricesApplied"),
          description: t("factory-sales.updatedBaleS", { repriced: String(repriced) }),
        });
      }
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      setShowProformaDialog(false);
      setSelectedProformaId("");
    },
    onError: (error: ClientErrorLike) => {
      showPriceUpdateError(error);
    },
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
