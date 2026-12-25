// Extracted from ./useCreditNoteTabState.ts
import { useEditSourceQuery } from "@/hooks/use-edit-source-query";
import { defined } from "@shared/defined";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { format } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { rememberHydratedVoucherVersion } from "@/lib/voucherEditVersion";
import {
  creditNoteSchema,
  type CreditNoteData,
  type CreditNoteFormData,
  type CreditNoteItem,
  type CreditNoteTabProps,
  type InventoryItem,
  type Location,
  type StockItem,
} from "./CreditNoteTabTypes";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";

export function useCreditNoteFormState(editVoucherId: CreditNoteTabProps["editVoucherId"]) {
  const { toast } = useToast();
  const { selectedCurrency, displayCurrency } = useCurrencyContext();
  const { selectedCompany } = useCompany();
  const [items, setItems] = useState<CreditNoteItem[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [itemQuantity, setItemQuantity] = useState("1");
  const [refundRate, setRefundRate] = useState("");
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingVoucherId, setEditingVoucherId] = useState<number | null>(null);
  const itemListRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const form = useCreditNoteForm();

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path],
  });

  const { data: allStockItems = [] } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path],
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  const { data: locationInventory = [] } = useQuery<InventoryItem[]>({
    queryKey: selectedLocationId ? [`/api/locations/${selectedLocationId}/inventory`] : [],
    enabled: selectedLocationId > 0,
  });

  const { data: editData, isLoading: editLoading } = useEditSourceQuery<CreditNoteData>({
    queryKey: editVoucherId ? [`/api/credit-notes/${editVoucherId}`] : [],
    enabled: !!editVoucherId,
  });

  const noteCurrency = isEditMode
    ? editData?.voucher?.currency === "ZMW"
      ? "ZMW"
      : "USD"
    : selectedCurrency === "ZMW" && displayCurrency === "ZMW"
      ? "ZMW"
      : "USD";
  // Currency changes must never reinterpret prices already entered in the
  // credit-note cart. New notes clear those prices; edits retain the original
  // voucher's locked currency and exchange rate.
  const previousNoteCurrency = useRef(noteCurrency);
  useEffect(() => {
    if (isEditMode) return;
    if (previousNoteCurrency.current !== noteCurrency) {
      previousNoteCurrency.current = noteCurrency;
      setItems([]);
      setRefundRate("");
    }
  }, [noteCurrency, isEditMode]);

  const noteDate = form.watch("voucherDate");
  const { data: datedZmwRate, isFetching: isFetchingNoteRate } = useQuery<{ rate: string } | null>({
    queryKey: ["/api/exchange-rates/latest", selectedCompany?.id, "USD", "ZMW", noteDate, "credit-note"],
    queryFn: async () => {
      const query = new URLSearchParams({
        companyId: String(defined(selectedCompany, "selected company").id),
        fromCurrency: "USD",
        toCurrency: "ZMW",
        asOf: noteDate,
      });
      try {
        const res = await apiRequest("GET", "/api/exchange-rates/latest?" + query.toString());
        return res.json();
      } catch {
        return null;
      }
    },
    enabled: !!selectedCompany?.id && noteCurrency === "ZMW" && !isEditMode && !!noteDate,
    staleTime: 0,
  });
  const savedNoteRate = Number(editData?.voucher?.exchangeRate);
  const datedNoteRate = Number(datedZmwRate?.rate);
  const resolveEditModeFiniteSaved = () =>
    isEditMode
      ? Number.isFinite(savedNoteRate) && savedNoteRate > 0
        ? savedNoteRate
        : null
      : !isFetchingNoteRate && datedZmwRate && Number.isFinite(datedNoteRate) && datedNoteRate > 0
        ? datedNoteRate
        : null;
  const noteRate = noteCurrency === "ZMW" ? resolveEditModeFiniteSaved() : null;
  useEffect(() => {
    if (editData && editVoucherId && !isEditMode) {
      setIsEditMode(true);
      setEditingVoucherId(editVoucherId);
      rememberHydratedVoucherVersion({ id: editVoucherId, editVersion: editData.editVersion });

      form.reset({
        noteType: editData.voucher.voucherType as "Credit Note" | "Debit Note",
        voucherDate: editData.voucher.voucherDate,
        cashAccountType: editData.cashAccountType,
        cashAccountId: editData.cashAccountId,
        cashAccountName: "",
        description: editData.voucher.description || "",
      });

      const firstLocationId = editData.items[0]?.locationId || 0;
      setSelectedLocationId(firstLocationId);

      const loadedItems: CreditNoteItem[] = editData.items.map((item, index) => ({
        rowKey: `existing-${editVoucherId}-${index}-${item.stockItemId}-${item.locationId}`,
        stockItemId: item.stockItemId,
        stockItemName: item.stockItemName,
        locationId: item.locationId,
        locationName: item.locationName,
        quantity: item.quantity,
        refundRate:
          editData.voucher.currency === "ZMW" && Number(editData.voucher.exchangeRate) > 0
            ? (Number(item.refundRate) * Number(editData.voucher.exchangeRate)).toFixed(2)
            : item.refundRate,
        inventoryCost: item.inventoryCost || "0",
        uom: item.uom,
      }));
      setItems(loadedItems);
    }
  }, [editData, editVoucherId, isEditMode, form]);
  return {
    toast,
    items,
    setItems,
    selectedLocationId,
    setSelectedLocationId,
    searchTerm,
    setSearchTerm,
    highlightedIndex,
    setHighlightedIndex,
    itemQuantity,
    setItemQuantity,
    refundRate,
    setRefundRate,
    isEditMode,
    setIsEditMode,
    editingVoucherId,
    setEditingVoucherId,
    itemListRef,
    searchInputRef,
    form,
    locations,
    allStockItems,
    locationInventory,
    editLoading,
    noteCurrency,
    noteRate,
  };
}

function useCreditNoteForm() {
  return useForm<CreditNoteFormData>({
    resolver: zodResolver(creditNoteSchema),
    defaultValues: {
      noteType: "Credit Note",
      voucherDate: format(new Date(), "yyyy-MM-dd"),
      cashAccountType: "",
      cashAccountId: 0,
      cashAccountName: "",
      description: "",
    },
  });
}
