// Extracted from ./useRetailPOSState.ts
import { defined } from "@shared/defined";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { invalidateSalesReportQueries } from "@/lib/salesReportBandwidthClient";
import { useRetailBarcodeScanner } from "./useRetailBarcodeScanner";
import { type CartRequestLine, fetchRetailCartPreview } from "./retailApi";
import type { RetailCartPreview } from "./retailTypes";
import { lookupRetailBarcode, readJson, type RetailPosItem, scanBeep, type ScanOutcome } from "./retailPosTypes";
import type { useRetailPOSLocalState } from "./useRetailPOSLocalState";
import type { useRetailPOSSetup } from "./useRetailPOSSetup";
import { API } from "@/lib/api/endpoints";
import { posText } from "@/i18n/catalog/pos";
import { voidAsync } from "@/lib/voidAsync";

/**
 * Keep this company and location's previous results on screen while the next
 * search loads, instead of swapping the list (and every photo) for a loading
 * message per query.
 */
function keepSameScopeResults<T>(companyId: unknown, locationId: unknown) {
  return (previous: T | undefined, previousQuery?: { queryKey: readonly unknown[] }) =>
    previousQuery?.queryKey[1] === companyId && previousQuery?.queryKey[2] === locationId ? previous : undefined;
}

type CartLine = Parameters<typeof useRetailPOSCatalog>[0]["cart"][number];

function toCartRequestLine(line: CartLine): CartRequestLine {
  return {
    variantId: line.variantId,
    quantity: line.cartQuantity,
    priceOverride: line.priceOverride ?? null,
    discountType: line.discountType ?? "none",
    discountValue: line.discountValue ?? 0,
    discountReason: line.discountReason ?? null,
  };
}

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
        `/api/pos/retail/items?locationId=${defined(selectedLocation, "selected location").id}&search=${encodeURIComponent(search)}&limit=60&inStockOnly=true`
      ),
    enabled: selectedCompany?.companyType === "retail" && Boolean(selectedLocation?.id),
    placeholderData: keepSameScopeResults<RetailPosItem[]>(selectedCompany?.id, selectedLocation?.id),
  });

  const checkoutItems: CartRequestLine[] = useMemo(() => cart.map(toCartRequestLine), [cart]);

  const previewSignature = JSON.stringify({
    companyId: selectedCompany?.id ?? null,
    locationId: selectedLocation?.id ?? null,
    items: checkoutItems,
    order: orderDiscount.payload,
  });

  /** Authoritative Subtotal → Discount → Tax → Total ladder and the approval policy. */
  const previewQuery = useQuery({
    queryKey: ["retail-cart-preview", previewSignature],
    queryFn: () => fetchRetailCartPreview(checkoutItems, orderDiscount.payload, selectedLocation?.id),
    enabled: selectedCompany?.companyType === "retail" && Boolean(selectedLocation?.id) && cart.length > 0,
    staleTime: 30_000,
  });
  const preview: RetailCartPreview | null = previewQuery.data ?? null;

  // Any change to the cart or sale discount invalidates a manager approval issued for it.
  useEffect(() => {
    setApprovalToken(null);
  }, [previewSignature, setApprovalToken]);

  const refreshRetailPos = () => refreshRetailPosQueries(selectedCompany?.id);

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
    return () => {
      scanScope.current = null;
    };
  }, [selectedCompany?.id, selectedLocation?.id]);

  const addItem = useCallback(
    (item: RetailPosItem, quantity = 1): ScanOutcome => {
      const available = itemsQuery.data?.find((entry) => entry.variantId === item.variantId) ?? item;
      return addCartItem(available, quantity);
    },
    [itemsQuery.data, addCartItem]
  );

  const scanBarcode = useCallback(
    async (rawBarcode: string) => {
      const barcode = rawBarcode.trim();
      if (!barcode) return;
      if (!selectedLocation?.id) {
        toast({ title: posText("pos.useRetailPOSCatalog.selectALocationFirst"), variant: "destructive" });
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

  useRetailBarcodeScanner(voidAsync(scanBarcode));
  return {
    itemsQuery,
    checkoutItems,
    previewSignature,
    previewQuery,
    preview,
    refreshRetailPos,
    addItem,
    scanBarcode,
  };
}

/** After a sale or return, refresh stock, sales, shift, customer and account views. */
async function refreshRetailPosQueries(companyId: number | undefined) {
  invalidateSalesReportQueries();
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["/api/financial/sales"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-sales"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-location-inventory", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-intake-detail", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-offload-preview", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-customer-balance"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-accounting-customer-history", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["/api/customers/stats", companyId] }),
    queryClient.invalidateQueries({ queryKey: [API.customers.list.path] }),
    queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] }),
  ]);
}
