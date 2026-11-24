// Extracted from ./useFactoryPendingInvoiceVerifyModelPart1Part1.ts
import { useMutation } from "@tanstack/react-query";
import type { useToast } from "@/hooks/use-toast";
import { keyStartsWith, queryClient } from "@/lib/queryClient";
import type { getApiRequest } from "@/lib/factoryApi";
import type { useLocation } from "wouter";
import type { OrderDetail } from "./types";

export function useFactoryPendingInvoiceVerifyModelPart1Part1Mutations({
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
  const verifyMutation = useMutation({
    mutationFn: async (data: { approved: boolean; notes?: string }) => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/verify`, data);
    },
    onSuccess: () => {
      toast({ title: "Order verified", description: "Now add charges and finalize the invoice" });
      queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customer-orders") });
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Verification failed", description: error.message, variant: "destructive" });
    },
  });

  const returnToLoadingMutation = useMutation({
    mutationFn: async () => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/return-to-loading`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customer-orders") });
      toast({ title: "Returned to loading", description: "The order has been returned for further loading" });
      navigate("/factory/invoicing?tab=invoices");
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Return failed", description: error.message, variant: "destructive" });
    },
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
      queryClient.setQueryData<OrderDetail>(["/api/factory/customer-orders", orderId], (previous) =>
        previous ? { ...previous, bookingInfo: saved.bookingInfo } : previous
      );
      queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customer-orders") });
      toast({ title: "Container info saved" });
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Assignment failed", description: error.message, variant: "destructive" });
    },
  });
  return { verifyMutation, returnToLoadingMutation, assignContainerMutation };
}
