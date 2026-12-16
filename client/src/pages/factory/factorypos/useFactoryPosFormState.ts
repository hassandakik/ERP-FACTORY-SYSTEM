// Extracted from ./useFactoryPosProductEntry.ts
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { getAppDate } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type {
  CartRow,
  EditSaleItem,
  ExpenseRow,
  InventoryItem,
  ParsedExpense,
  PosCustomer,
  PosLedgerAccount,
  PosLocation,
  PosSale,
  SavedSale,
} from "./types";
import { emptyRow } from "./utils";
import { loadFactoryPosSalesHistory, type FactoryPosSalesHistory } from "./factoryPosSalesHistory";
import { API } from "@/lib/api/endpoints";

export function useFactoryPosFormState() {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const printRef = useRef<HTMLDivElement>(null);
  const inputRefs = useRef<{ [key: string]: HTMLInputElement | null }>({});

  // Edit mode — populated from ?edit=<id> query param
  const editSaleId = (() => {
    const p = new URLSearchParams(window.location.search).get("edit");
    return p ? parseInt(p) : null;
  })();

  const saleHeader = useSaleHeader();
  const [rows, setRows] = useState<CartRow[]>([emptyRow("1")]);
  const [expenseRows, setExpenseRows] = useState<ExpenseRow[]>([]);
  const [search, setSearch] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const itemListRef = useRef<HTMLDivElement>(null);
  const [savedSale, setSavedSale] = useState<SavedSale | null>(null);
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [voidId, setVoidId] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [editLoaded, setEditLoaded] = useState(false);

  // Mobile state
  const [mobileRowEditOpen, setMobileRowEditOpen] = useState(false);
  const [mobileRowEditIdx, setMobileRowEditIdx] = useState<number | null>(null);
  const [mobileBrowseOpen, setMobileBrowseOpen] = useState(false);
  const [mobileBrowseSearch, setMobileBrowseSearch] = useState("");
  const [mobileRowTarget, setMobileRowTarget] = useState<number | null>(null);

  // Queries
  const { data: locations } = useQuery<PosLocation[]>({
    queryKey: companyQueryKey(API.locations.list.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const { data: allCustomers } = useQuery<PosCustomer[]>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const { data: inventory, isLoading: invLoading } = useQuery<InventoryItem[]>({
    queryKey: companyQueryKey("/api/factory/location-inventory", selectedCompany?.id, saleHeader.locationId),
    queryFn: async () => {
      if (!saleHeader.locationId) return [];
      const res = await fetch(`/api/factory/location-inventory/${saleHeader.locationId}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!saleHeader.locationId && Boolean(selectedCompany?.id),
  });
  // Factory POS needs cash and deduction options even when the user has no
  // general Accounting module access. This endpoint is read-only, limited to
  // the active Factory company, and protected by the Factory POS page grant.
  const {
    data: ledgerAccounts,
    isLoading: accountOptionsLoading,
    isError: accountOptionsError,
  } = useQuery<PosLedgerAccount[]>({
    queryKey: ["/api/factory/pos/account-options", selectedCompany?.id],
    queryFn: async () => {
      const response = await fetch("/api/factory/pos/account-options", { credentials: "include" });
      if (!response.ok) throw new Error("Failed to load Factory POS payment accounts");
      return (await response.json()) as PosLedgerAccount[];
    },
    enabled: !!selectedCompany?.id,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const cashAccounts = (ledgerAccounts || []).filter((a) => a.accountType === "Cash");

  // Company changes invalidate every local draft selection, not just the cash account.
  // Never allow a previous company's unsaved POS rows or edit hydration to survive.
  useEffect(() => {
    saleHeader.setCashAccountId("");
    saleHeader.setLocationId("");
    saleHeader.setSelectedCustomerId("");
    saleHeader.setCustomerName("");
    setRows([emptyRow("1")]);
    setExpenseRows([]);
    setSavedSale(null);
    setVoidId(null);
    setEditLoaded(false);
    setShowPrintDialog(false);
  }, [
    selectedCompany?.id,
    saleHeader.setCashAccountId,
    saleHeader.setCustomerName,
    saleHeader.setLocationId,
    saleHeader.setSelectedCustomerId,
  ]);
  const { data: salesHistory, isLoading: salesLoading } = useQuery<FactoryPosSalesHistory>({
    queryKey: companyQueryKey("/api/factory/pos/sales", selectedCompany?.id, "history"),
    queryFn: ({ signal }) => loadFactoryPosSalesHistory(signal),
    enabled: showHistory && Boolean(selectedCompany?.id),
  });
  const sales: PosSale[] | undefined = salesHistory?.sales;
  const salesComplete = salesHistory?.complete === true;
  const { data: authUser } = useQuery<{ fullName?: string; name?: string; username?: string; email?: string }>({
    queryKey: [API.auth.me.path],
  });
  const printUserName = authUser?.fullName || authUser?.name || authUser?.username || authUser?.email || "User";

  // Fetch existing sale when in edit mode
  const { data: editSaleData } = useQuery({
    queryKey: companyQueryKey("/api/factory/pos/sales", selectedCompany?.id, editSaleId),
    queryFn: async () => {
      if (!editSaleId) return null;
      const res = await fetch(`/api/factory/pos/sales/${editSaleId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Sale not found");
      return res.json();
    },
    enabled: !!editSaleId && Boolean(selectedCompany?.id),
  });

  // Populate form when edit data loads
  useEffect(() => {
    if (!editSaleData || editLoaded) return;
    saleHeader.setLocationId(editSaleData.locationId ? String(editSaleData.locationId) : "");
    saleHeader.setCustomerName(editSaleData.customerName || "");
    saleHeader.setPaymentType((editSaleData.paymentType as "CASH" | "CREDIT") || "CASH");
    saleHeader.setSelectedCustomerId(editSaleData.customerId ? String(editSaleData.customerId) : "");
    saleHeader.setNotes(editSaleData.notes || "");
    saleHeader.setTxDate(editSaleData.txDate || getAppDate());
    saleHeader.setCurrencyCode(editSaleData.currencyCode || "USD");
    saleHeader.setCashAccountId(editSaleData.cashAccountId ? String(editSaleData.cashAccountId) : "");
    if (editSaleData.items && editSaleData.items.length > 0) {
      setRows(
        editSaleData.items.map((it: EditSaleItem) => ({
          id: String(it.id),
          productId: it.productId || null,
          productName: it.productName,
          articleCode: it.refSacReference ? (it.articleCode || "") + " · " + it.refSacReference : it.articleCode || "",
          ...(it.refSacReference
            ? {
                refSacReference: it.refSacReference,
                refSacCompanyId: selectedCompany?.id,
                refSacLocationId: Number(editSaleData.locationId),
              }
            : {}),
          availableQty: it.refSacReference ? 1 : 9999,
          quantity: parseInt(String(it.quantity), 10) || 1,
          unitPrice: parseFloat(String(it.unitPrice)) || 0,
          weightPerBale: Number(it.refSacWeightKg || 0),
        }))
      );
    }
    if (editSaleData.expensesJson) {
      try {
        const expArr = JSON.parse(editSaleData.expensesJson);
        setExpenseRows(expArr.map((e: ParsedExpense) => buildIdFields(e)));
      } catch {
        /* ignore */
      }
    }
    setEditLoaded(true);
  }, [
    editSaleData,
    editLoaded,
    selectedCompany?.id,
    saleHeader.setCashAccountId,
    saleHeader.setCurrencyCode,
    saleHeader.setCustomerName,
    saleHeader.setLocationId,
    saleHeader.setNotes,
    saleHeader.setPaymentType,
    saleHeader.setSelectedCustomerId,
    saleHeader.setTxDate,
  ]);
  const saleCustomer = {
    customerName: saleHeader.customerName,
    setCustomerName: saleHeader.setCustomerName,
    selectedCustomerId: saleHeader.selectedCustomerId,
    setSelectedCustomerId: saleHeader.setSelectedCustomerId,
  };
  return {
    selectedCompany,
    toast,
    navigate,
    printRef,
    inputRefs,
    editSaleId,
    locationId: saleHeader.locationId,
    setLocationId: saleHeader.setLocationId,
    ...saleCustomer,
    paymentType: saleHeader.paymentType,
    setPaymentType: saleHeader.setPaymentType,
    notes: saleHeader.notes,
    setNotes: saleHeader.setNotes,
    txDate: saleHeader.txDate,
    setTxDate: saleHeader.setTxDate,
    currencyCode: saleHeader.currencyCode,
    setCurrencyCode: saleHeader.setCurrencyCode,
    cashAccountId: saleHeader.cashAccountId,
    setCashAccountId: saleHeader.setCashAccountId,
    rows,
    setRows,
    expenseRows,
    setExpenseRows,
    search,
    setSearch,
    highlightedIndex,
    setHighlightedIndex,
    searchRef,
    itemListRef,
    savedSale,
    setSavedSale,
    showPrintDialog,
    setShowPrintDialog,
    voidId,
    setVoidId,
    showHistory,
    setShowHistory,
    mobileRowEditOpen,
    setMobileRowEditOpen,
    mobileRowEditIdx,
    setMobileRowEditIdx,
    mobileBrowseOpen,
    setMobileBrowseOpen,
    mobileBrowseSearch,
    setMobileBrowseSearch,
    mobileRowTarget,
    setMobileRowTarget,
    locations,
    allCustomers,
    inventory,
    invLoading,
    ledgerAccounts,
    accountOptionsLoading,
    accountOptionsError,
    cashAccounts,
    sales,
    salesComplete,
    salesLoading,
    printUserName,
    editSaleData,
  };
}

function buildIdFields(e: ParsedExpense) {
  return {
    id: String(Date.now() + Math.random()),
    accountId: String(e.accountId),
    description: e.description || "",
    amount: String(e.amount),
  };
}

function useSaleHeader() {
  const [locationId, setLocationId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [paymentType, setPaymentType] = useState<"CASH" | "CREDIT">("CASH");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [txDate, setTxDate] = useState(getAppDate());
  const [currencyCode, setCurrencyCode] = useState("USD");
  const [cashAccountId, setCashAccountId] = useState<string>("");
  return {
    locationId,
    setLocationId,
    customerName,
    setCustomerName,
    paymentType,
    setPaymentType,
    selectedCustomerId,
    setSelectedCustomerId,
    notes,
    setNotes,
    txDate,
    setTxDate,
    currencyCode,
    setCurrencyCode,
    cashAccountId,
    setCashAccountId,
  };
}
