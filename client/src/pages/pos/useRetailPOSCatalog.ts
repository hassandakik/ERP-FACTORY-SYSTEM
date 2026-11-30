// Extracted from ./useRetailPOSState.ts
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { invalidateSalesReportQueries } from "@/lib/salesReportBandwidthClient";
import { useRetailBarcodeScanner } from "./useRetailBarcodeScanner";
import { type CartRequestLine, fetchRetailCartPreview } from "./retailWave2Api";
import type { RetailCartPreview } from "./retailWave2Types";
import { isRetailOrderDiscountReady, retailOrderDiscountPayload } from "./retailOrderDiscount";
import {
  lookupRetailBarcode,
  readJson,
  type RetailPosItem,
  scanBeep,
  type ScanOutcome,
} from "./retailPosTypes";
import type { useRetailPOSLocalState } from "./useRetailPOSLocalState";
import type { useRetailPOSSetup } from "./useRetailPOSSetup";

export function useRetailPOSCatalog({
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
}: Pick<
  ReturnType<typeof useRetailPOSLocalState>,
  | "selectedCompany"
  | "selectedLocation"
  | "search"
  | "cart"
  | "orderDiscount"
  | "setApprovalToken"
  | "setCart"
  | "addCartItem"
  | "toast"
  | "setLastScan"
  | "setScanText"
> &
  Pick<ReturnType<typeof useRetailPOSSetup>, "focusScan">) {
  const itemsQuery = useQuery({
    queryKey: ["retail-pos-items", selectedCompany?.id, selectedLocation?.id, search, "in-stock"],
    queryFn: () =>
      readJson<RetailPosItem[]>(
        `/api/pos/retail/items?locationId=${selectedLocation!.id}&search=${encodeURIComponent(search)}&limit=60&inStockOnly=true`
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

  const orderDiscountPayload = retailOrderDiscountPayload(orderDiscount);
  const orderDiscountReady = isRetailOrderDiscountReady(orderDiscount);
  const previewSignature = JSON.stringify({
    companyId: selectedCompany?.id ?? null,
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

  // Any change to the cart or sale discount invalidates a manager approval issued for it.
  useEffect(() => {
    setApprovalToken(null);
  }, [previewSignature, setApprovalToken]);

  const refreshRetailPos = async () => {
    invalidateSalesReportQueries();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["/api/financial/sales"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-pos-sales"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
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

  // Do not infer zero stock from a missing search result: the catalog is paginated.
  // For variants in the returned page, keep the cart's available quantity current.
  useEffect(() => {
    if (!itemsQuery.data) return;
    const stockById = new Map(itemsQuery.data.map((item) => [item.variantId, item.quantity]));
    setCart((current) => {
      let changed = false;
      const next = current.map((line) => {
        const quantity = stockById.get(line.variantId);
        if (quantity === undefined || quantity === line.quantity) return line;
        changed = true;
        return { ...line, quantity };
      });
      return changed ? next : current;
    });
  }, [itemsQuery.data, setCart]);

  // A delayed barcode response must never add a previous location's stock.
  const scanScope = useRef<object | null>(null);
  useLayoutEffect(() => {
    scanScope.current = {};
    return () => { scanScope.current = null; };
  }, [selectedCompany?.id, selectedLocation?.id]);

  const addItem = useCallback((item: RetailPosItem, quantity = 1): ScanOutcome => {
    const available = itemsQuery.data?.find((entry) => entry.variantId === item.variantId) ?? item;
    return addCartItem(available, quantity);
  }, [itemsQuery.data, addCartItem]);

  const scanBarcode = useCallback(
    async (rawBarcode: string) => {
      const barcode = rawBarcode.trim();
      if (!barcode) return;
      if (!selectedLocation?.id) {
        toast({ title: "Select a location first", variant: "destructive" });
        return;
      }
      const scope = scanScope.current;
      if (!scope) return;
      let outcome: ScanOutcome;
      try {
        const result = await lookupRetailBarcode(barcode, selectedLocation.id);
        if (scanScope.current !== scope) return;
        if (result.kind === "unknown") outcome = { status: "unknown", barcode };
        else if (result.kind === "inactive") outcome = { status: "inactive", item: result.item };
        else outcome = addCartItem(result.item, 1, true);
      } catch (error) {
        if (scanScope.current !== scope) return;
        outcome = { status: "error", barcode, message: error instanceof Error ? error.message : String(error) };
      }
      setLastScan(outcome);
      scanBeep(outcome.status === "added");
      // Clear after every scanner read so the next scan never appends to a stale code. Keep free
      // text that is clearly a product search (letters only / words) so the grid stays filtered.
      if (outcome.status !== "unknown" || /^\S*\d\S*$/.test(barcode)) setScanText("");
      focusScan();
    },
    [selectedLocation?.id, addCartItem, focusScan, toast, setScanText, setLastScan]
  );

  useRetailBarcodeScanner(scanBarcode);
  return {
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
  };
}
