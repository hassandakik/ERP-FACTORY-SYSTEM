// Extracted from ./RetailPOS.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import { retailCartWithinStock } from "./useRetailCartState";
import type { RetailCustomerSummary } from "./retailWave2Types";
import { type RetailPaymentDraft } from "./retailPosTypes";
import { useRetailPOSLocalState } from "./useRetailPOSLocalState";
import { useRetailPOSSetup } from "./useRetailPOSSetup";
import { useRetailPOSCatalog } from "./useRetailPOSCatalog";
import { useRetailPOSSaleMutations } from "./useRetailPOSSaleMutations";

export function useRetailPOSState() {
  const localState = useRetailPOSLocalState();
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
    addCartItem,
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
    payments,
    setPayments,
    customer,
    setCustomer,
    adjustLine,
    setAdjustLine,
    approvalToken,
    setApprovalToken,
    approvalRequest,
    setApprovalRequest,
  } = localState;
  const setup = useRetailPOSSetup({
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
    setAdjustLine,
    setApprovalToken,
    scanText,
  });
  const {
    scanInputRef,
    saleAttemptRef,
    paymentAccounts,
    isPosRole,
    locations,
    printReceipt,
    receiptPortal,
    receiptPaperWidth,
    setReceiptPaperWidth,
    focusScan,
  } = setup;

  const catalog = useRetailPOSCatalog({
    selectedCompany,
    selectedLocation,
    search,
    cart,
    setApprovalToken,
    setCart,
    toast,
    setLastScan,
    setScanText,
    addCartItem,
    focusScan,
  });
  const {
    itemsQuery,
    checkoutItems,
    previewSignature,
    previewQuery,
    preview,
    refreshRetailPos,
    addItem,
    scanBarcode,
  } = catalog;

  const saleMutations = useRetailPOSSaleMutations({
    selectedLocation,
    cart,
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
    setApprovalToken,
    setApprovalRequest,
    toast,
    saleAttemptRef,
    focusScan,
    preview,
    previewQuery,
    previewSignature,
    checkoutItems,
    refreshRetailPos,
  });
  const { saleMutation, approvalMutation } = saleMutations;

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
    retailCartWithinStock(cart) &&
    paymentsValid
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
    setExchangeSale,
    setLastSale,
    setLastScan,
    setNotes,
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
