// Extracted from ./useRetailPOSState.ts
import { useState } from "react";
import { useRetailCartState } from "./useRetailCartState";
import { EMPTY_RETAIL_ORDER_DISCOUNT, type RetailOrderDiscountDraft } from "./retailOrderDiscount";
import { useCompany } from "@/contexts/CompanyContext";
import { useLocation as useLocationContext } from "@/contexts/LocationContext";
import { useToast } from "@/hooks/use-toast";
import type { RetailCustomerSummary } from "./retailWave2Types";
import { type CartLine, type RetailSale, type ScanOutcome } from "./retailPosTypes";

export function useRetailPOSLocalState() {
  const { selectedCompany } = useCompany();
  const { selectedLocation, setSelectedLocation } = useLocationContext();
  const { toast } = useToast();
  const [scanText, setScanText] = useState("");
  const [search, setSearch] = useState("");
  const { cart, setCart, addCartItem } = useRetailCartState();
  const [notes, setNotes] = useState("");
  const [lastScan, setLastScan] = useState<ScanOutcome | null>(null);
  const [lastSale, setLastSale] = useState<RetailSale | null>(null);
  const [exchangeSale, setExchangeSale] = useState<RetailSale | null>(null);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [settlementAccount, setSettlementAccount] = useState("");
  const [customer, setCustomer] = useState<RetailCustomerSummary | null>(null);
  const [orderDiscount, setOrderDiscount] = useState<RetailOrderDiscountDraft>(EMPTY_RETAIL_ORDER_DISCOUNT);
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
  };
}
