// Extracted from ./useRetailPOSState.ts
import { useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useLocation as useLocationContext } from "@/contexts/LocationContext";
import { useToast } from "@/hooks/use-toast";
import type { RetailShift } from "./RetailShiftPanel";
import type { RetailCustomerSummary } from "./retailWave2Types";
import { type CartLine, type RetailPaymentDraft, type RetailSale, type ScanOutcome } from "./retailPosTypes";

export function useRetailPOSLocalState() {
  const { selectedCompany } = useCompany();
  const { selectedLocation, setSelectedLocation } = useLocationContext();
  const { toast } = useToast();
  const [scanText, setScanText] = useState("");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notes, setNotes] = useState("");
  const [lastScan, setLastScan] = useState<ScanOutcome | null>(null);
  const [lastSale, setLastSale] = useState<RetailSale | null>(null);
  const [exchangeSale, setExchangeSale] = useState<RetailSale | null>(null);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [currentShift, setCurrentShift] = useState<RetailShift | null>(null);
  const [payments, setPayments] = useState<RetailPaymentDraft[]>([{ method: "cash", amount: 0, tenderedAmount: null }]);
  const [customer, setCustomer] = useState<RetailCustomerSummary | null>(null);
  const [orderDiscount, setOrderDiscount] = useState<{
    type: "none" | "percent" | "fixed";
    value: number;
    reason: string;
  }>({ type: "none", value: 0, reason: "" });
  const [orderDiscountOpen, setOrderDiscountOpen] = useState(false);
  const [adjustLine, setAdjustLine] = useState<CartLine | null>(null);
  const [approvalToken, setApprovalToken] = useState<string | null>(null);
  const [approvalRequest, setApprovalRequest] = useState<{
    open: boolean;
    reasons: string[];
    pending: boolean;
    error: string | null;
  }>({ open: false, reasons: [], pending: false, error: null });
  return {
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
  };
}
