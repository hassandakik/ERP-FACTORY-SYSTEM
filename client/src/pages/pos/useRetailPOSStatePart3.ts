// Extracted from ./useRetailPOSState.ts
import { useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useRetailBarcodeScanner } from "./useRetailBarcodeScanner";
import { type CartRequestLine, fetchRetailCartPreview } from "./retailWave2Api";
import type { RetailCartPreview } from "./retailWave2Types";
import {
  type CartLine,
  lookupRetailBarcode,
  readJson,
  type RetailPosItem,
  scanBeep,
  type ScanOutcome,
} from "./retailPosTypes";
import type { useRetailPOSStatePart1 } from "./useRetailPOSStatePart1";
import type { useRetailPOSStatePart2 } from "./useRetailPOSStatePart2";

export function useRetailPOSStatePart3({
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
}: Pick<
  ReturnType<typeof useRetailPOSStatePart1>,
  | "selectedCompany"
  | "selectedLocation"
  | "search"
  | "cart"
  | "orderDiscount"
  | "setApprovalToken"
  | "setCart"
  | "toast"
  | "setLastScan"
  | "setScanText"
> &
  Pick<ReturnType<typeof useRetailPOSStatePart2>, "allowNegative" | "focusScan">) {
  const itemsQuery = useQuery({
    queryKey: ["retail-pos-items", selectedCompany?.id, selectedLocation?.id, search],
    queryFn: () =>
      readJson<RetailPosItem[]>(
        `/api/pos/retail/items?locationId=${selectedLocation!.id}&search=${encodeURIComponent(search)}&limit=60`
      ),
    enabled: selectedCompany?.companyType === "retail" && Boolean(selectedLocation?.id),
  });

  const checkoutItems: CartRequestLine[] = useMemo(
    () =>
      cart.map((line) => ({
        variantId: line.variantId,
        quantity: line.cartQuantity,
        priceOverride: line.priceOverride ?? null,
        discountType: line.discountType ?? "none",
        discountValue: line.discountValue ?? 0,
        discountReason: line.discountReason ?? null,
      })),
    [cart]
  );

  const orderDiscountPayload = useMemo(
    () => ({ type: orderDiscount.type, value: orderDiscount.value, reason: orderDiscount.reason.trim() || null }),
    [orderDiscount]
  );

  const previewSignature = JSON.stringify({
    locationId: selectedLocation?.id ?? null,
    items: checkoutItems,
    order: orderDiscountPayload,
  });

  /** Authoritative Subtotal → Discount → Tax → Total ladder and the approval policy. */
  const previewQuery = useQuery({
    queryKey: ["retail-cart-preview", previewSignature],
    queryFn: () => fetchRetailCartPreview(checkoutItems, orderDiscountPayload, selectedLocation?.id),
    enabled: selectedCompany?.companyType === "retail" && Boolean(selectedLocation?.id) && cart.length > 0,
    staleTime: 30_000,
  });
  const preview: RetailCartPreview | null = previewQuery.data ?? null;

  // Any change to the cart or order discount invalidates a manager approval issued for it.
  useEffect(() => {
    setApprovalToken(null);
  }, [previewSignature, setApprovalToken]);

  const refreshRetailPos = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-pos-sales"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-shift-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-shift-ledger-balance"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-current-shift"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-pos-customer-balance"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-accounting-customer-history", selectedCompany?.id] }),
      queryClient.invalidateQueries({ queryKey: ["/api/customers/stats", selectedCompany?.id] }),
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/accounts/all"] }),
    ]);
  };

  const cartQuantityOf = (variantId: number, lines: CartLine[] = cart) =>
    lines.find((line) => line.variantId === variantId)?.cartQuantity ?? 0;

  /** Adds one unit, enforcing the same stock rule the server applies at checkout. */
  const addItem = (item: RetailPosItem, quantity = 1): ScanOutcome => {
    const nextQuantity = cartQuantityOf(item.variantId) + quantity;
    if (nextQuantity > item.quantity && !allowNegative) {
      return { status: "out", item, cartQuantity: nextQuantity - quantity };
    }
    setCart((current) => {
      const existing = current.find((line) => line.variantId === item.variantId);
      if (existing) {
        return current.map((line) =>
          line.variantId === item.variantId ? { ...line, ...item, cartQuantity: line.cartQuantity + quantity } : line
        );
      }
      return [...current, { ...item, cartQuantity: quantity }];
    });
    return {
      status: "added",
      item,
      cartQuantity: nextQuantity,
      warning: nextQuantity > item.quantity ? `Only ${item.quantity} in stock here` : undefined,
    };
  };

  const scanBarcode = useCallback(
    async (rawBarcode: string) => {
      const barcode = rawBarcode.trim();
      if (!barcode) return;
      if (!selectedLocation?.id) {
        toast({ title: "Select a location first", variant: "destructive" });
        return;
      }
      let outcome: ScanOutcome;
      try {
        const result = await lookupRetailBarcode(barcode, selectedLocation.id);
        if (result.kind === "unknown") outcome = { status: "unknown", barcode };
        else if (result.kind === "inactive") outcome = { status: "inactive", item: result.item };
        else outcome = addItem(result.item);
      } catch (error) {
        outcome = { status: "error", barcode, message: error instanceof Error ? error.message : String(error) };
      }
      setLastScan(outcome);
      scanBeep(outcome.status === "added");
      // Clear after every scanner read so the next scan never appends to a stale code. Keep free
      // text that is clearly a product search (letters only / words) so the grid stays filtered.
      if (outcome.status !== "unknown" || /^\S*\d\S*$/.test(barcode)) setScanText("");
      focusScan();
    },
    // addItem reads the latest cart through state; recreate when the cart or location changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedLocation?.id, cart, allowNegative, focusScan, toast, setScanText, setLastScan]
  );

  useRetailBarcodeScanner(scanBarcode);
  return {
    itemsQuery,
    checkoutItems,
    orderDiscountPayload,
    previewSignature,
    previewQuery,
    preview,
    refreshRetailPos,
    addItem,
    scanBarcode,
  };
}
