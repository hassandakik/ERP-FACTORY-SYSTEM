// Extracted from ./useRetailPOSState.ts
import { useMutation } from "@tanstack/react-query";
import { retailCartWithinStock } from "./useRetailCartState";
import { EMPTY_RETAIL_ORDER_DISCOUNT } from "./retailOrderDiscount";
import { apiRequest } from "@/lib/queryClient";
import { requestRetailDiscountApproval } from "./retailWave2Api";
import { makeKey, type RetailPaymentDraft, type RetailSale } from "./retailPosTypes";
import type { useRetailPOSLocalState } from "./useRetailPOSLocalState";
import type { useRetailPOSSetup } from "./useRetailPOSSetup";
import type { useRetailPOSCatalog } from "./useRetailPOSCatalog";

export function useRetailPOSSaleMutations({
  selectedLocation,
  cart,
  customer,
  notes,
  payment,
  settlementAccount,
  approvalToken,
  setCart,
  setNotes,
  setLastScan,
  setLastSale,
  setCustomer,
  setOrderDiscount,
  setOrderDiscountOpen,
  setSettlementAccount,
  setApprovalToken,
  setApprovalRequest,
  toast,
  saleAttemptRef,
  focusScan,
  preview,
  previewQuery,
  previewSignature,
  checkoutItems,
  orderDiscountPayload,
  orderDiscountReady,
  refreshRetailPos,
}: Pick<
  ReturnType<typeof useRetailPOSLocalState>,
  | "selectedLocation"
  | "cart"
  | "customer"
  | "notes"
  | "settlementAccount"
  | "approvalToken"
  | "setCart"
  | "setNotes"
  | "setLastScan"
  | "setLastSale"
  | "setCustomer"
  | "setOrderDiscount"
  | "setOrderDiscountOpen"
  | "setSettlementAccount"
  | "setApprovalToken"
  | "setApprovalRequest"
  | "toast"
> &
  { payment: RetailPaymentDraft | null } &
  Pick<ReturnType<typeof useRetailPOSSetup>, "saleAttemptRef" | "focusScan"> &
  Pick<
    ReturnType<typeof useRetailPOSCatalog>,
    | "preview"
    | "previewQuery"
    | "previewSignature"
    | "checkoutItems"
    | "orderDiscountPayload"
    | "orderDiscountReady"
    | "refreshRetailPos"
  >) {
  const saleMutation = useMutation({
    // The approval token can be passed explicitly so the retry right after a manager
    // approves uses the fresh token instead of the state value from this render.
    mutationFn: async (options?: { approvalToken?: string | null }) => {
      if (!selectedLocation?.id || !cart.length) throw new Error("Select a location and add at least one item");
      if (!retailCartWithinStock(cart)) throw new Error("Insufficient stock. Reduce the quantity in the cart.");
      if (!orderDiscountReady) throw new Error("Enter a valid whole-sale discount and reason");
      if (!preview || previewQuery.isFetching || previewQuery.isError) throw previewQuery.error ?? new Error("Wait for the sale total to be calculated");
      if (!payment) throw new Error("Select a valid cash, bank or customer account");
      if (payment.method === "credit" && !customer?.id) throw new Error("Select a customer for this credit sale");
      const payments = [payment];
      const fingerprint = JSON.stringify({
        locationId: selectedLocation.id,
        previewSignature,
        customerId: customer?.id ?? null,
        notes: notes.trim(),
        payments,
      });
      const paymentTotal = payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
      if (Math.abs(paymentTotal - preview.pricing.totalAmount) > 0.005) {
        throw new Error("Payments must equal the sale total");
      }
      if (
        payments.some(
          (payment) =>
            payment.method === "cash" &&
            payment.tenderedAmount != null &&
            Number(payment.tenderedAmount) + 0.000001 < Number(payment.amount)
        )
      ) {
        throw new Error("Cash tendered cannot be less than the cash payment");
      }
      if (!saleAttemptRef.current || saleAttemptRef.current.fingerprint !== fingerprint) {
        saleAttemptRef.current = { fingerprint, key: makeKey("retail-sale") };
      }
      const response = await apiRequest("POST", "/api/pos/retail/sales", {
        locationId: selectedLocation.id,
        idempotencyKey: saleAttemptRef.current.key,
        notes: notes.trim() || undefined,
        customerId: customer?.id ?? null,
        customerName: customer?.legalName ?? null,
        payments,
        items: checkoutItems,
        orderDiscount: orderDiscountPayload ?? undefined,
        approvalToken: options?.approvalToken ?? approvalToken ?? undefined,
      });
      return (await response.json()) as { replayed: boolean; sale: RetailSale };
    },
    onSuccess: async (data) => {
      saleAttemptRef.current = null;
      setCart([]);
      setNotes("");
      setLastScan(null);
      setLastSale(data.sale);
      setCustomer(null);
      setOrderDiscount(EMPTY_RETAIL_ORDER_DISCOUNT);
      setOrderDiscountOpen(false);
      // Retain the selected money account for the next checkout, but never
      // carry the previous customer’s credit choice forward.
      if (settlementAccount === "credit") setSettlementAccount("");
      setApprovalToken(null);
      setApprovalRequest({ open: false, reasons: [], pending: false, error: null });
      focusScan();
      await refreshRetailPos();
      toast(
        data.replayed
          ? {
              title: "Sale already recorded",
              description: "This checkout was already saved. Stock was not deducted twice.",
            }
          : { title: "Sale completed", description: "Exact variant stock was deducted." }
      );
      focusScan();
    },
    onError: (error) => {
      const status = (error as Error & { status?: number }).status;
      const code = (error as Error & { code?: string }).code;
      if (status === 428 && code === "DISCOUNT_APPROVAL_REQUIRED") {
        setApprovalRequest({ open: true, reasons: preview?.policy.reasons ?? [], pending: false, error: null });
        toast({ title: "Manager approval required", description: error.message });
        return;
      }
      if (status === 409 && error.message.includes("Insufficient stock")) void refreshRetailPos();
      toast({ title: "Sale failed", description: error.message, variant: "destructive" });
      focusScan();
    },
  });

  const approvalMutation = useMutation({
    mutationFn: (credentials: { username: string; password: string }) =>
      requestRetailDiscountApproval({
        managerUsername: credentials.username,
        managerPassword: credentials.password,
        reason: orderDiscountPayload?.reason ?? undefined,
        items: checkoutItems,
        orderDiscount: orderDiscountPayload,
      }),
    onSuccess: (data) => {
      if (!data.approvalToken) {
        setApprovalRequest({ open: false, reasons: [], pending: false, error: null });
        return;
      }
      setApprovalToken(data.approvalToken);
      setApprovalRequest({ open: false, reasons: [], pending: false, error: null });
      toast({
        title: "Discount approved",
        description: `Approved by ${data.managerName ?? "manager"}. Completing sale…`,
      });
      saleMutation.mutate({ approvalToken: data.approvalToken });
    },
    onError: (error) => setApprovalRequest((current) => ({ ...current, pending: false, error: error.message })),
  });
  return { saleMutation, approvalMutation };
}
