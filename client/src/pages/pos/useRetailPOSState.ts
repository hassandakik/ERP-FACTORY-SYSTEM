// Extracted from ./RetailPOS.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import type { RetailCustomerSummary } from "./retailWave2Types";
import { type RetailPaymentDraft } from "./retailPosTypes";
import { useRetailPOSStatePart1 } from "./useRetailPOSStatePart1";
import { useRetailPOSStatePart2 } from "./useRetailPOSStatePart2";
import { useRetailPOSStatePart3 } from "./useRetailPOSStatePart3";
import { useRetailPOSStatePart4 } from "./useRetailPOSStatePart4";

export function useRetailPOSState() {
  const step1Result = useRetailPOSStatePart1();
  const {
    selectedCompany,
    selectedLocation,
    setSelectedLocation,
    toast,
    scanText,
    setScanText,
    search,
    setSearch,
    cart,
    setCart,
    notes,
    setNotes,
    lastScan,
    setLastScan,
    lastSale,
    setLastSale,
    exchangeSale,
    setExchangeSale,
    returnDialogOpen,
    setReturnDialogOpen,
    currentShift,
    setCurrentShift,
    payments,
    setPayments,
    customer,
    setCustomer,
    orderDiscount,
    setOrderDiscount,
    orderDiscountOpen,
    setOrderDiscountOpen,
    adjustLine,
    setAdjustLine,
    approvalToken,
    setApprovalToken,
    approvalRequest,
    setApprovalRequest,
  } = step1Result;
  const step2Result = useRetailPOSStatePart2({
    selectedCompany,
    selectedLocation,
    setSelectedLocation,
    setCart,
    setPayments,
    setNotes,
    setScanText,
    setSearch,
    setLastScan,
    setLastSale,
    setReturnDialogOpen,
    setCustomer,
    setOrderDiscount,
    setOrderDiscountOpen,
    setAdjustLine,
    setApprovalToken,
    scanText,
  });
  const {
    scanInputRef,
    saleAttemptRef,
    allowNegative,
    paymentAccounts,
    isPosRole,
    locations,
    printReceipt,
    receiptPortal,
    receiptPaperWidth,
    setReceiptPaperWidth,
    focusScan,
  } = step2Result;

  const step3Result = useRetailPOSStatePart3({
    selectedCompany,
    selectedLocation,
    search,
    cart,
    orderDiscount,
    setApprovalToken,
    setCart,
    toast,
    setLastScan,
    setScanText,
    allowNegative,
    focusScan,
  });
  const {
    itemsQuery,
    checkoutItems,
    orderDiscountPayload,
    previewSignature,
    previewQuery,
    preview,
    refreshRetailPos,
    addItem,
    scanBarcode,
  } = step3Result;

  const step4Result = useRetailPOSStatePart4({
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
  });
  const { saleMutation, approvalMutation } = step4Result;

  const total = preview?.pricing.totalAmount ?? cart.reduce((sum, line) => sum + line.price * line.cartQuantity, 0);
  const units = cart.reduce((sum, line) => sum + line.cartQuantity, 0);
  const ladder = preview?.pricing ?? null;
  const settings = preview?.settings ?? null;
  const requiresApproval = Boolean(preview?.policy.requiresApproval) && !approvalToken;

  // Reprice the default single tender without silently reverting a cashier's selected
  // card/bank method to cash. A split tender is kept intact for manual rebalancing.
  useEffect(() => {
    const amount = Number(total.toFixed(2));
    setPayments((current) => {
      if (current.length !== 1) return current;
      const payment = current[0];
      return [
        {
          ...payment,
          amount,
          tenderedAmount: payment.method === "cash" ? Math.max(amount, Number(payment.tenderedAmount ?? 0)) : null,
        },
      ];
    });
  }, [total, setPayments]);

  const paymentTotal = payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const hasCreditTender = payments.some((payment) => payment.method === "credit");
  const creditAmount = payments.reduce(
    (sum, payment) => (payment.method === "credit" ? sum + Number(payment.amount || 0) : sum),
    0
  );
  const paymentsValid =
    (!hasCreditTender || Boolean(customer?.id)) &&
    Boolean(paymentAccounts) &&
    Math.abs(paymentTotal - total) <= 0.005 &&
    payments.every(
      (payment) =>
        Number(payment.amount) > 0 &&
        (payment.method === "credit"
          ? Boolean(customer?.id)
          : Boolean(payment.ledgerAccountId || payment.bankAccountId)) &&
        (payment.method !== "cash" ||
          payment.tenderedAmount == null ||
          Number(payment.tenderedAmount) + 0.000001 >= Number(payment.amount))
    );
  const canCompleteSale = Boolean(
    cart.length &&
    preview &&
    !previewQuery.isFetching &&
    !saleMutation.isPending &&
    paymentsValid &&
    (!isPosRole || currentShift)
  );

  // Credit is owed by the selected customer; clearing the customer must never
  // leave an on-account tender that the server would reject at checkout.
  const selectCustomer = (next: RetailCustomerSummary | null) => {
    if (!next?.id) {
      setPayments((current) =>
        current.map((payment) =>
          payment.method === "credit"
            ? ({ method: "cash", amount: payment.amount, tenderedAmount: null } as RetailPaymentDraft)
            : payment
        )
      );
    }
    setCustomer(next);
  };
  return {
    addItem,
    adjustLine,
    approvalMutation,
    approvalRequest,
    canCompleteSale,
    cart,
    creditAmount,
    currentShift,
    customer,
    exchangeSale,
    focusScan,
    hasCreditTender,
    isPosRole,
    itemsQuery,
    ladder,
    lastSale,
    lastScan,
    locations,
    notes,
    orderDiscount,
    orderDiscountOpen,
    paymentAccounts,
    payments,
    printReceipt,
    receiptPaperWidth,
    receiptPortal,
    refreshRetailPos,
    requiresApproval,
    returnDialogOpen,
    saleMutation,
    scanBarcode,
    scanInputRef,
    scanText,
    selectCustomer,
    selectedCompany,
    selectedLocation,
    setAdjustLine,
    setApprovalRequest,
    setCart,
    setCurrentShift,
    setExchangeSale,
    setLastSale,
    setLastScan,
    setNotes,
    setOrderDiscount,
    setOrderDiscountOpen,
    setPayments,
    setReceiptPaperWidth,
    setReturnDialogOpen,
    setScanText,
    setSelectedLocation,
    settings,
    total,
    units,
  };
}
