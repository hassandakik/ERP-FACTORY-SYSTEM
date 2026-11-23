// Extracted from ./useRetailPOSState.ts
import { useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import type { RetailPaymentAccounts } from "./RetailPaymentAccountSelect";
import { useRetailReceiptPrinter } from "./retailReceipt";
import { canSellIntoNegative, type Location, readJson } from "./retailPosTypes";
import type { useRetailPOSStatePart1 } from "./useRetailPOSStatePart1";

export function useRetailPOSStatePart2({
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
}: Pick<
  ReturnType<typeof useRetailPOSStatePart1>,
  | "selectedCompany"
  | "selectedLocation"
  | "setSelectedLocation"
  | "setCart"
  | "setPayments"
  | "setNotes"
  | "setScanText"
  | "setSearch"
  | "setLastScan"
  | "setLastSale"
  | "setReturnDialogOpen"
  | "setCustomer"
  | "setOrderDiscount"
  | "setOrderDiscountOpen"
  | "setAdjustLine"
  | "setApprovalToken"
  | "scanText"
>) {
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const saleAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const allowNegative = canSellIntoNegative(selectedCompany);

  const locationsQuery = useQuery({
    queryKey: ["retail-pos-locations", selectedCompany?.id],
    queryFn: () => readJson<Location[]>("/api/locations"),
    enabled: selectedCompany?.companyType === "retail",
  });
  const paymentAccountsQuery = useQuery<RetailPaymentAccounts>({
    queryKey: ["retail-payment-accounts", selectedCompany?.id],
    queryFn: () => readJson<RetailPaymentAccounts>("/api/pos/retail/payment-accounts"),
    enabled: selectedCompany?.companyType === "retail",
  });
  const paymentAccounts = paymentAccountsQuery.data;
  const isPosRole = selectedCompany?.role === "POS";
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
    setPayments([{ method: "cash", amount: 0, tenderedAmount: null }]);
    setNotes("");
    setScanText("");
    setSearch("");
    setLastScan(null);
    setLastSale(null);
    setReturnDialogOpen(false);
    setCustomer(null);
    setOrderDiscount({ type: "none", value: 0, reason: "" });
    setOrderDiscountOpen(false);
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
    setPayments,
    setCustomer,
    setOrderDiscount,
    setOrderDiscountOpen,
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
    allowNegative,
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
