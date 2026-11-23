// Extracted from ./useRetailPOSState.ts
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { requestRetailDiscountApproval } from "./retailWave2Api";
import { makeKey, type RetailSale } from "./retailPosTypes";
import type { useRetailPOSStatePart1 } from "./useRetailPOSStatePart1";
import type { useRetailPOSStatePart2 } from "./useRetailPOSStatePart2";
import type { useRetailPOSStatePart3 } from "./useRetailPOSStatePart3";

export function useRetailPOSStatePart4({
  selectedLocation,
  cart,
  orderDiscount,
  currentShift,
  customer,
  notes,
  payments,
  approvalToken,
  setCart,
  setNotes,
  setLastScan,
  setLastSale,
  setCustomer,
  setPayments,
  setOrderDiscount,
  setOrderDiscountOpen,
  setApprovalToken,
  setApprovalRequest,
  toast,
  isPosRole,
  saleAttemptRef,
  focusScan,
  preview,
  previewQuery,
  previewSignature,
  checkoutItems,
  orderDiscountPayload,
  refreshRetailPos,
}: Pick<
  ReturnType<typeof useRetailPOSStatePart1>,
  | "selectedLocation"
  | "cart"
  | "orderDiscount"
  | "currentShift"
  | "customer"
  | "notes"
  | "payments"
  | "approvalToken"
  | "setCart"
  | "setNotes"
  | "setLastScan"
  | "setLastSale"
  | "setCustomer"
  | "setPayments"
  | "setOrderDiscount"
  | "setOrderDiscountOpen"
  | "setApprovalToken"
  | "setApprovalRequest"
  | "toast"
> &
  Pick<ReturnType<typeof useRetailPOSStatePart2>, "isPosRole" | "saleAttemptRef" | "focusScan"> &
  Pick<
    ReturnType<typeof useRetailPOSStatePart3>,
    "preview" | "previewQuery" | "previewSignature" | "checkoutItems" | "orderDiscountPayload" | "refreshRetailPos"
  >) {
  const saleMutation = useMutation({
    // The approval token can be passed explicitly so the retry right after a manager
    // approves uses the fresh token instead of the state value from this render.
    mutationFn: async (options?: { approvalToken?: string | null }) => {
      if (!selectedLocation?.id || !cart.length) throw new Error("Select a location and add at least one item");
      if (orderDiscount.type !== "none" && !orderDiscount.reason.trim()) {
        throw new Error("A reason is required for the whole-sale discount");
      }
      if (isPosRole && !currentShift) throw new Error("Open a cashier shift before completing a sale");
      if (!preview) throw previewQuery.error ?? new Error();
      const fingerprint = JSON.stringify({
        locationId: selectedLocation.id,
        shiftId: currentShift?.id ?? null,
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
        shiftId: currentShift?.id ?? undefined,
        payments,
        items: checkoutItems,
        orderDiscount: orderDiscount.type === "none" ? undefined : orderDiscountPayload,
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
      // A credit or split tender belongs to the completed sale only.
      setPayments([{ method: "cash", amount: 0, tenderedAmount: null }]);
      setOrderDiscount({ type: "none", value: 0, reason: "" });
      setOrderDiscountOpen(false);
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
      toast({ title: "Sale failed", description: error.message, variant: "destructive" });
      focusScan();
    },
  });

  const approvalMutation = useMutation({
    mutationFn: (credentials: { username: string; password: string }) =>
      requestRetailDiscountApproval({
        managerUsername: credentials.username,
        managerPassword: credentials.password,
        reason: orderDiscount.reason.trim() || undefined,
        items: checkoutItems,
        orderDiscount: orderDiscount.type === "none" ? null : orderDiscountPayload,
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
