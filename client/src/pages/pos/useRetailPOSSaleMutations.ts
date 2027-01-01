import type { ClientErrorLike } from "@/lib/clientError";
import type { CartLine } from "./retailPosTypes";
import type { Location } from "../../contexts/LocationContext";
// Extracted from ./useRetailPOSState.ts
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import { retailCartWithinStock } from "./useRetailCartState";
import { assertRetailSalePayments } from "./retailSaleReadiness";
import { apiRequest } from "@/lib/queryClient";
import { requestRetailDiscountApproval } from "./retailApi";
import { makeKey, type RetailPaymentDraft, type RetailSale } from "./retailPosTypes";
import type { useRetailPOSLocalState } from "./useRetailPOSLocalState";
import type { useRetailPOSSetup } from "./useRetailPOSSetup";
import type { useRetailPOSCatalog } from "./useRetailPOSCatalog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

const needsApproval = (error: ClientErrorLike & { status?: number }) =>
  error.status === 428 && error.code === "DISCOUNT_APPROVAL_REQUIRED";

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
  orderDiscount,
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
  | "orderDiscount"
  | "setSettlementAccount"
  | "setApprovalToken"
  | "setApprovalRequest"
  | "toast"
> & { payment: RetailPaymentDraft | null } & Pick<
    ReturnType<typeof useRetailPOSSetup>,
    "saleAttemptRef" | "focusScan"
  > &
  Pick<
    ReturnType<typeof useRetailPOSCatalog>,
    "preview" | "previewQuery" | "previewSignature" | "checkoutItems" | "refreshRetailPos"
  >) {
  const { t } = useModuleTranslation(posCatalog);
  const clearCheckout = (sale: RetailSale) => {
    saleAttemptRef.current = null;
    setCart([]);
    setNotes("");
    setLastScan(null);
    setLastSale(sale);
    setCustomer(null);
    orderDiscount.reset();
    // Retain the selected money account for the next checkout, but never
    // carry the previous customer’s credit choice forward.
    if (settlementAccount === "credit") setSettlementAccount("");
    setApprovalToken(null);
    setApprovalRequest({ open: false, reasons: [], pending: false, error: null });
    focusScan();
  };
  const saleMutation = useSaveAction({
    // The approval token can be passed explicitly so the retry right after a manager
    // approves uses the fresh token instead of the state value from this render.
    mutationFn: async (options?: { approvalToken?: string | null }) => {
      assertRetailCheckoutReady(selectedLocation, cart);
      if (!orderDiscount.ready) throw new Error(posText("pos.enterAValidWhole"));
      if (!preview || previewQuery.isFetching || previewQuery.isError)
        throw previewQuery.error ?? new Error(posText("pos.waitForTheSale"));
      if (!payment) throw new Error(posText("pos.selectAValidCash"));
      if (payment.method === "credit" && !customer?.id) throw new Error(posText("pos.selectACustomerFor"));
      const payments = [payment];
      const fingerprint = JSON.stringify({
        locationId: selectedLocation.id,
        previewSignature,
        customerId: customer?.id ?? null,
        notes: notes.trim(),
        payments,
      });
      assertRetailSalePayments(payments, preview.pricing.totalAmount);
      if (!saleAttemptRef.current || saleAttemptRef.current.fingerprint !== fingerprint) {
        saleAttemptRef.current = { fingerprint, key: makeKey("retail-sale") };
      }
      const buildApiRequestInput = (activeSaleAttemptRefCurrent: NonNullable<typeof saleAttemptRef.current>) => ({
        locationId: selectedLocation.id,
        idempotencyKey: activeSaleAttemptRefCurrent.key,
        notes: notes.trim() || undefined,
        customerId: customer?.id ?? null,
        customerName: customer?.legalName ?? null,
        payments,
        items: checkoutItems,
        orderDiscount: orderDiscount.payload ?? undefined,
        approvalToken: options?.approvalToken ?? approvalToken ?? undefined,
      });
      const response = await apiRequest("POST", "/api/pos/retail/sales", buildApiRequestInput(saleAttemptRef.current));
      const data = (await response.json()) as { replayed: boolean; sale: RetailSale };
      // The counter is ready for the next customer before the lists are loaded again.
      clearCheckout(data.sale);
      await refreshRetailPos();
      return data;
    },
    success: saleMessage,
    onSaved: focusScan,
    onFailed: (error: ClientErrorLike & { status?: number }) => {
      if (needsApproval(error)) {
        setApprovalRequest({ open: true, reasons: preview?.policy.reasons ?? [], pending: false, error: null });
        return;
      }
      if (error.status === 409 && error.message?.includes("Insufficient stock")) void refreshRetailPos();
      focusScan();
    },
    errorTitle: (error) =>
      needsApproval(error)
        ? { title: t("pos.useRetailPOSSaleMutations.managerApprovalRequired"), description: error.message }
        : t("pos.useRetailPOSSaleMutations.saleFailed"),
  });

  const approvalMutation = useSaveAction({
    mutationFn: (credentials: { username: string; password: string }) =>
      requestRetailDiscountApproval({
        managerUsername: credentials.username,
        managerPassword: credentials.password,
        reason: orderDiscount.payload?.reason ?? undefined,
        items: checkoutItems,
        orderDiscount: orderDiscount.payload,
      }),
    onSaved: (data) => {
      if (!data.approvalToken) {
        setApprovalRequest({ open: false, reasons: [], pending: false, error: null });
        return;
      }
      setApprovalToken(data.approvalToken);
      setApprovalRequest({ open: false, reasons: [], pending: false, error: null });
      toast({
        title: t("pos.useRetailPOSSaleMutations.discountApproved"),
        description: t("pos.useRetailPOSSaleMutations.approvedByCompletingSale", {
          managerName: data.managerName ?? "manager",
        }),
      });
      saleMutation.mutate({ approvalToken: data.approvalToken });
    },
    onFailed: (error) =>
      setApprovalRequest((current) => ({ ...current, pending: false, error: error.message ?? null })),
    // The approval dialog shows the reason itself.
    errorTitle: shownOnScreen,
  });
  return { saleMutation, approvalMutation };
}

function saleMessage({ replayed }: { replayed: boolean }) {
  return replayed
    ? { title: posText("pos.saleAlreadyRecorded"), description: posText("pos.thisCheckoutWasAlready") }
    : { title: posText("pos.saleCompleted"), description: posText("pos.exactVariantStockWas") };
}

function assertRetailCheckoutReady(
  selectedLocation: Location | null,
  cart: CartLine[]
): asserts selectedLocation is Location {
  if (!selectedLocation?.id || !cart.length) throw new Error(posText("pos.selectALocationAnd"));
  if (!retailCartWithinStock(cart)) throw new Error(posText("pos.insufficientStockReduceThe"));
}
