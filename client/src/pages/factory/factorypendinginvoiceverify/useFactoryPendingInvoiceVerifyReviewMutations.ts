// Extracted from ./useFactoryPendingInvoiceVerifyFormState.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { useMutation } from "@tanstack/react-query";
import type { useToast } from "@/hooks/use-toast";
import { keyStartsWith, queryClient } from "@/lib/queryClient";
import type { getApiRequest } from "@/lib/factoryApi";
import type { useLocation } from "wouter";
import type { OrderDetail } from "./types";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFactoryPendingInvoiceVerifyReviewMutations({
  modeApiRequest,
  navigate,
  orderId,
  toast,
}: {
  modeApiRequest: ReturnType<typeof getApiRequest>;
  navigate: ReturnType<typeof useLocation>[1];
  orderId: string;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const verifyMutation = useSaveAction({
    mutationFn: async (data: { approved: boolean; notes?: string }) => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/verify`, data);
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: { title: t("factory-sales.orderVerified"), description: t("factory-sales.nowAddChargesAnd") },
    errorTitle: t("factory-sales.verificationFailed"),
  });

  const returnToLoadingMutation = useSaveAction({
    mutationFn: async () => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/return-to-loading`);
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: { title: t("factory-sales.returnedToLoading"), description: t("factory-sales.theOrderHasBeen") },
    onSaved: () => navigate("/factory/invoicing?tab=invoices"),
    errorTitle: t("factory-sales.returnFailed"),
  });

  const assignContainerMutation = useMutation({
    mutationFn: async (data: {
      containerNumber: string;
      shippingCompany: string;
      containerNotes: string;
      bookingInfo: string;
      destination: string;
    }) => {
      const response = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/assign-container`, data);
      return (await response.json()) as { bookingInfo: string | null };
    },
    onSuccess: (saved) => {
      // Keep this form's query in sync immediately instead of displaying a stale blank value.
      queryClient.setQueryData<OrderDetail>([API.factory.customerOrders.path, orderId], (previous) =>
        previous ? { ...previous, bookingInfo: saved.bookingInfo } : previous
      );
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      toast({ title: t("factory-sales.containerInfoSaved") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.assignmentFailed") }),
  });
  return { verifyMutation, returnToLoadingMutation, assignContainerMutation };
}
