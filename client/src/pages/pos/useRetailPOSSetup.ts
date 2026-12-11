// Extracted from ./useRetailPOSState.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import type { RetailPaymentAccounts } from "./RetailPaymentAccountSelect";
import { useRetailReceiptPrinter } from "./retailReceipt";
import { type Location, readJson } from "./retailPosTypes";
import type { useRetailPOSLocalState } from "./useRetailPOSLocalState";
import { API } from "@/lib/api/endpoints";

export function useRetailPOSSetup({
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
  orderDiscount: { reset: resetOrderDiscount },
  setAdjustLine,
  setApprovalToken,
  scanText,
}: Pick<
  ReturnType<typeof useRetailPOSLocalState>,
  | "selectedCompany"
  | "selectedLocation"
  | "setSelectedLocation"
  | "setCart"
  | "setSettlementAccount"
  | "setNotes"
  | "setScanText"
  | "setSearch"
  | "setLastScan"
  | "setLastSale"
  | "setReturnDialogOpen"
  | "setCustomer"
  | "orderDiscount"
  | "setAdjustLine"
  | "setApprovalToken"
  | "scanText"
>) {
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const saleAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const { locationsQuery, paymentAccounts } = useRetailPOSAccountQueries(selectedCompany);
  const isPosRole = hasRolePermission(selectedCompany?.role, "pos.terminal");
  const assignedLocationId = selectedCompany?.assignedLocationId ?? null;
  const locations = (locationsQuery.data ?? [])
    .filter((location) => location.id > 0)
    .filter((location) => !isPosRole || location.id === assignedLocationId);
  const {
    printReceipt,
    portal: receiptPortal,
    paperWidth: receiptPaperWidth,
    setPaperWidth: setReceiptPaperWidth,
  } = useRetailReceiptPrinter(selectedCompany?.name, selectedLocation?.name);

  const focusScan = useCallback(() => {
    window.setTimeout(() => scanInputRef.current?.focus({ preventScroll: true }), 30);
  }, []);

  useEffect(() => {
    if (isPosRole) {
      const assignedLocation = locations.find((location) => location.id === assignedLocationId) ?? null;
      if (selectedLocation?.id !== assignedLocation?.id) setSelectedLocation(assignedLocation);
      return;
    }
    if (!selectedLocation && locations.length === 1) setSelectedLocation(locations[0]);
  }, [assignedLocationId, isPosRole, locations, selectedLocation, setSelectedLocation]);

  useEffect(() => {
    setCart([]);
    setSettlementAccount("");
    setNotes("");
    setScanText("");
    setSearch("");
    setLastScan(null);
    setLastSale(null);
    setReturnDialogOpen(false);
    setCustomer(null);
    resetOrderDiscount();
    setAdjustLine(null);
    setApprovalToken(null);
  }, [
    selectedCompany?.id,
    selectedLocation?.id,
    setScanText,
    setSearch,
    setCart,
    setNotes,
    setLastScan,
    setLastSale,
    setReturnDialogOpen,
    setSettlementAccount,
    setCustomer,
    resetOrderDiscount,
    setAdjustLine,
    setApprovalToken,
  ]);

  // Typing filters the item grid; debounce so a hardware scan does not fire a query per character.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(scanText.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [scanText, setSearch]);

  // Keep the scan field ready whenever the cashier comes back to the window.
  useEffect(() => {
    window.addEventListener("focus", focusScan);
    return () => window.removeEventListener("focus", focusScan);
  }, [focusScan]);
  return {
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
  };
}

/** The POS locations and the cash/bank accounts a retail sale can settle to. */
function useRetailPOSAccountQueries(selectedCompany: ReturnType<typeof useRetailPOSLocalState>["selectedCompany"]) {
  const locationsQuery = useQuery({
    queryKey: ["retail-pos-locations", selectedCompany?.id],
    queryFn: () => readJson<Location[]>(API.locations.list.path),
    enabled: selectedCompany?.companyType === "retail",
  });
  const paymentAccountsQuery = useQuery<RetailPaymentAccounts>({
    queryKey: ["retail-payment-accounts", selectedCompany?.id],
    queryFn: () => readJson<RetailPaymentAccounts>("/api/pos/retail/payment-accounts"),
    enabled: selectedCompany?.companyType === "retail",
  });
  return { locationsQuery, paymentAccounts: paymentAccountsQuery.data };
}
