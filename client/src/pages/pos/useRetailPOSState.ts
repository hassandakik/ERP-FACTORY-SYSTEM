// Extracted from ./RetailPOS.tsx to keep that module under the source-size cap.
import { retailCartWithinStock } from "./useRetailCartState";
import type { RetailCustomerSummary } from "./retailWave2Types";
import { buildRetailCheckoutPayment } from "./RetailPaymentAccountSelect";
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
    settlementAccount,
    setSettlementAccount,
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
  } = localState;
  const setup = useRetailPOSSetup({
    selectedCompany,
    selectedLocation,
    setSelectedLocation,
    setCart,
    setSettlementAccount,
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
    orderDiscount,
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
    orderDiscountPayload,
    orderDiscountReady,
    previewSignature,
    previewQuery,
    preview,
    refreshRetailPos,
    addItem,
    scanBarcode,
  } = catalog;

  const total = preview?.pricing.totalAmount ?? cart.reduce((sum, line) => sum + line.price * line.cartQuantity, 0);
  const units = cart.reduce((sum, line) => sum + line.cartQuantity, 0);
  const ladder = preview?.pricing ?? null;
  const settings = preview?.settings ?? null;
  const requiresApproval = Boolean(preview?.policy.requiresApproval) && !approvalToken;

  const hasCreditTender = settlementAccount === "credit";
  const creditAmount = hasCreditTender ? total : 0;
  // The cart preview is authoritative; the cashier never types a second amount.
  const payment = buildRetailCheckoutPayment(settlementAccount, total, paymentAccounts, customer?.id);

  const saleMutations = useRetailPOSSaleMutations({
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
  });
  const { saleMutation, approvalMutation } = saleMutations;

  const canCompleteSale = Boolean(
    cart.length &&
    preview &&
    !previewQuery.isFetching &&
    !previewQuery.isError &&
    !saleMutation.isPending &&
    retailCartWithinStock(cart) &&
    orderDiscountReady &&
    payment
  );

  // Clearing a customer on a credit sale must require a new customer or
  // an explicit cash/bank choice, rather than silently collecting cash.
  const selectCustomer = (next: RetailCustomerSummary | null) => setCustomer(next);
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
    orderDiscount,
    orderDiscountOpen,
    paymentAccounts,
    settlementAccount,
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
    setOrderDiscount,
    setOrderDiscountOpen,
    setSettlementAccount,
    setReceiptPaperWidth,
    setReturnDialogOpen,
    setScanText,
    setSelectedLocation,
    settings,
    total,
    units,
  };
}
