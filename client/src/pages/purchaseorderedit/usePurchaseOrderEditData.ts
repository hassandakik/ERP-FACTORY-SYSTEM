// Extracted from ./usePurchaseOrderEditState.ts
import { linkedLineAmount } from "@shared/linkedPurchaseOrderAmounts";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { useEffect, useRef, useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import type { LineItem, PurchaseOrder, StockItem } from "./types";
import { API } from "@/lib/api/endpoints";

export function usePurchaseOrderEditData() {
  const [, erpParams] = useRoute("/purchase-orders/:id/edit");
  const [, propertiesParams] = useRoute("/properties/purchase-orders/:id/edit");
  const params = erpParams ?? propertiesParams;
  const [, navigate] = useLocation();
  const handleBack = useBackToParent();
  const { toast } = useToast();
  const poId = params?.id ? parseInt(params.id) : null;
  useEscapeToParent("/containers");
  const { selectedCompany } = useCompany();
  const isFactory = selectedCompany?.companyType === "factory" || selectedCompany?.companyType === "factory_v2";

  const linkedSaveKey = useRef<{ fingerprint: string; key: string } | null>(null);
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [adjustmentReference, setAdjustmentReference] = useState("");
  const [adjustmentConfirmed, setAdjustmentConfirmed] = useState(false);
  const [freightCreditorSelection, setFreightCreditorSelection] = useState("");
  const [freightCreditorConfirmed, setFreightCreditorConfirmed] = useState(false);
  const [poNumber, setPoNumber] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [status, setStatus] = useState("Open");
  const [items, setItems] = useState<LineItem[]>([]);
  const [freight, setFreight] = useState("0");
  const [surcharge, setSurcharge] = useState("0");
  const [fumigation, setFumigation] = useState("0");
  const [documentCharges, setDocumentCharges] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [otherCharges, setOtherCharges] = useState("0");
  const [freightPaidBy, setFreightPaidBy] = useState<"supplier" | "own" | "parent">("supplier");
  const [freightOwnAccountId, setFreightOwnAccountId] = useState<number | null>(null);
  const [freightParentAccountId, setFreightParentAccountId] = useState<number | null>(null);

  const [showItemSidebar, setShowItemSidebar] = useState(false);
  const [activeRow, setActiveRow] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [sidebarTop, setSidebarTop] = useState(0);
  const focusIdRef = useRef(0);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: stockItems } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id],
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  const {
    data: po,
    isLoading,
    error,
  } = useQuery<PurchaseOrder>({
    queryKey: [`/api/purchase-orders/${poId}`],
    enabled: !!poId,
  });

  const { data: ledgerAccounts } = useQuery<Array<{ id: number; name: string }>>({
    queryKey: [API.ledgerAccounts.picker.path],
    enabled: isFactory,
  });

  const { data: parentFreightAccounts } = useQuery<
    Array<{ id: number; name: string; code: string; accountType: string }>
  >({
    queryKey: companyQueryKey("/api/purchase-orders/parent-freight-accounts", selectedCompany?.id),
    retry: false,
    enabled: Boolean(selectedCompany?.id) && !isFactory,
  });

  const isNew = poId === null;
  const {
    data: nextPoData,
    refetch: refetchNextPo,
    isFetching: isFetchingNextPo,
  } = useQuery<{ poNumber: string }>({
    queryKey: ["/api/purchase-orders/next-po-number"],
    enabled: isNew,
    staleTime: 15000,
  });

  useEffect(() => {
    if (isNew && nextPoData?.poNumber && !poNumber) setPoNumber(nextPoData.poNumber);
  }, [isNew, nextPoData, poNumber]);

  useEffect(() => {
    if (!po) return;
    setPoNumber(po.poNumber);
    setCurrency(po.currency);
    setStatus(po.status);
    setItems(
      po.items.map((item) => ({
        id: item.id,
        stockItemId: item.stockItemId,
        itemName: item.itemName,
        quantity: item.quantity,
        rate: po.currency === "ZMW" ? (item.nativeRate ?? "") : item.rate,
        lineTotal: po.currency === "ZMW" ? (item.nativeLineTotal ?? "") : item.lineTotal,
      }))
    );
    setFreight((po.currency === "ZMW" ? po.nativeFreight : po.freight) || "0");
    setSurcharge((po.currency === "ZMW" ? po.nativeSurcharge : po.surcharge) || "0");
    setFumigation((po.currency === "ZMW" ? po.nativeFumigation : po.fumigation) || "0");
    setDocumentCharges((po.currency === "ZMW" ? po.nativeDocumentCharges : po.documentCharges) || "0");
    setDiscount((po.currency === "ZMW" ? po.nativeDiscount : po.discount) || "0");
    setOtherCharges((po.currency === "ZMW" ? po.nativeOtherCharges : po.otherCharges) || "0");
    setFreightPaidBy((po.freightPaidBy as "supplier" | "own" | "parent") || "supplier");
    setFreightOwnAccountId(po.freightOwnAccountId ?? null);
    setFreightParentAccountId(po.freightParentAccountId ?? null);
    setAdjustmentConfirmed(false);
    setFreightCreditorSelection("");
    setFreightCreditorConfirmed(false);
  }, [po]);

  const updateMutation = useMutation({
    mutationFn: async (data: {
      poNumber: string;
      currency: string;
      status: string;
      items: LineItem[];
      freight: string;
      surcharge: string;
      fumigation: string;
      documentCharges: string;
      discount: string;
      otherCharges: string;
      freightPaidBy?: string;
      freightOwnAccountId?: number | null;
      freightParentAccountId?: number | null;
    }) => {
      const linked = po?.linkedEdit;
      if (!linked) return apiRequest("PATCH", `/api/purchase-orders/${poId}`, data);
      if (!linked.editable || !po || !adjustmentReason.trim())
        throw new Error("Verified open linked PO and adjustment evidence required");
      const historical = linked.originKind === "historical-po";
      const sameAmount = (a: unknown, b: unknown) => Number(a ?? 0) === Number(b ?? 0);
      if (
        data.poNumber !== po.poNumber ||
        data.currency !== po.currency ||
        data.status !== po.status ||
        (!historical &&
          ["freight", "surcharge", "fumigation", "documentCharges", "discount", "otherCharges"].some(
            (k) => !sameAmount(data[k as keyof typeof data], po[k as keyof PurchaseOrder])
          )) ||
        (data.freightPaidBy ?? "supplier") !== (po.freightPaidBy ?? "supplier") ||
        (data.freightOwnAccountId ?? null) !== (po.freightOwnAccountId ?? null) ||
        (data.freightParentAccountId ?? null) !== (po.freightParentAccountId ?? null)
      )
        throw new Error("Linked PO number, status, currency and original payer identity are protected.");
      if (
        historical &&
        (!linked.freightContext || (!linked.freightContext.freightEditable && !sameAmount(data.freight, po.freight)))
      )
        throw new Error("Migrate the original freight account to Properties before changing its freight.");
      const original = new Map(po.items.map((item) => [item.id, item]));
      const links = new Map(linked.rows.map((row) => [row.localLineId, row.lineLinkId]));
      if (
        data.items.length !== linked.rows.length ||
        new Set(data.items.map((item) => item.id)).size !== linked.rows.length
      )
        throw new Error("Every original linked line must be retained exactly once");
      const lines = data.items.map((item) => {
        const old = original.get(item.id),
          link = item.id === undefined ? undefined : links.get(item.id);
        if (!old || !link) throw new Error("Every original linked line must be retained exactly once");
        const changed = item.stockItemId !== old.stockItemId || (historical && item.itemName !== old.itemName);
        if (changed && !item.stockItemId)
          throw new Error(
            historical
              ? "Select a verified historical article from the stock picker"
              : "Select a verified replacement product on an open imported PO"
          );
        if (linkedLineAmount(item.quantity, item.rate) === null)
          throw new Error(
            "Enter positive quantities with at most three decimals and nonnegative USD rates with at most two decimals."
          );
        // Historical corrections record the selected article name; open imported
        // POs keep the original description and only replace the product.
        return {
          lineLinkId: link,
          quantity: item.quantity,
          rate: item.rate,
          itemName: changed && historical ? item.itemName : old.itemName,
          ...(changed && item.stockItemId ? { replacementStockItemId: item.stockItemId } : {}),
        };
      });
      if (
        linked.originKind === "historical-po" &&
        (!adjustmentConfirmed || adjustmentReference.trim().length < 5 || adjustmentReason.trim().length < 8)
      )
        throw new Error("Confirm the real supplier adjustment document and evidence before saving");
      const charges = Object.fromEntries(
        ["freight", "surcharge", "fumigation", "documentCharges", "discount", "otherCharges"].map((field) => {
          const raw = String(data[field as keyof typeof data] ?? "").trim() || "0";
          if (historical && !/^\d+(?:\.\d{1,2})?$/.test(raw))
            throw new Error("Enter nonnegative USD charges with at most two decimal places");
          return [field, raw];
        })
      );
      const currentCreditor =
        linked.freightContext?.payer === "supplier"
          ? "supplier"
          : String(linked.freightContext?.successorAccountId ?? "");
      const changingFreight =
        historical && freightCreditorSelection !== "" && freightCreditorSelection !== currentCreditor;
      if (
        changingFreight &&
        (!freightCreditorConfirmed ||
          !linked.freightContext?.freightEditable ||
          (freightCreditorSelection !== "supplier" &&
            !linked.freightContext.creditorChoices?.some((a) => String(a.id) === freightCreditorSelection)))
      )
        throw new Error(
          "Choose an eligible Properties freight creditor and confirm the reviewed full unpaid freight amount"
        );
      const freightPayerChange = changingFreight
        ? {
            creditor:
              freightCreditorSelection === "supplier"
                ? { payer: "supplier", accountId: null }
                : { payer: "parent", accountId: Number(freightCreditorSelection) },
            confirmedUnpaidFreight: true,
          }
        : undefined;
      const payload = {
        expectedVersion: linked.version,
        reason: adjustmentReason.trim(),
        lines,
        ...(historical
          ? {
              charges,
              supplierAdjustmentReference: adjustmentReference.trim(),
              documentEvidence: adjustmentReason.trim(),
              confirmedNewSupplierAdjustment: true,
              ...(freightPayerChange ? { freightPayerChange } : {}),
            }
          : {}),
      };
      const fingerprint = JSON.stringify([linked.tradeId, payload]);
      if (linkedSaveKey.current?.fingerprint !== fingerprint)
        linkedSaveKey.current = { fingerprint, key: crypto.randomUUID() };
      return apiRequest(
        "PATCH",
        `/api/intercompany-container-trading/linked-trades/${linked.tradeId}`,
        { ...payload, requestKey: linkedSaveKey.current.key },
        false,
        180000
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/purchase-orders/${poId}`] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.containers.list.path] });
      if (po?.containerId) void queryClient.invalidateQueries({ queryKey: [`/api/containers/${po.containerId}`] });
      toast({ title: "Purchase Order Updated", description: "The purchase order has been updated successfully." });
      if (po?.linkedEdit) {
        void queryClient.invalidateQueries({
          predicate: (q) =>
            typeof q.queryKey[0] === "string" &&
            /^\/api\/(purchase-orders|containers|ledger-accounts|daybook|suppliers|intercompany-container-trading)(\/|\?|$)/.test(
              q.queryKey[0]
            ),
        });
        void queryClient.invalidateQueries({ queryKey: ["/api/containers/active"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/intercompany-container-trading/linked-trades"] });
        navigate(
          (selectedCompany?.companyType === "properties" ? "/properties" : "") + "/containers/" + po.containerId
        );
      } else navigate("/daybook");
    },
    onError: (mutationError: ClientErrorLike) => {
      if (mutationError?._handledGlobally) return;
      toast({
        title: "Update Failed",
        description: mutationError.message || "Failed to update purchase order",
        variant: "destructive",
      });
    },
  });

  const syncParentJvMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", `/api/purchase-orders/${poId}/sync-parent-voucher`, {});
      return response.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [`/api/purchase-orders/${poId}`] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      if (po?.containerId) {
        void queryClient.invalidateQueries({ queryKey: [`/api/containers/${po.containerId}`] });
        void queryClient.invalidateQueries({ queryKey: [`/api/containers/${po.containerId}/sync-voucher`] });
      }
      toast({
        title: data?.found ? "Parent JV Synced" : "No Parent JV Found",
        description:
          data?.message ??
          (data?.found ? `Updated to ${data?.intercoTotal}` : "No INTERCO-PARENT voucher exists for this PO"),
        variant: data?.found ? "default" : "destructive",
      });
    },
    onError: (mutationError: ClientErrorLike) => {
      if (mutationError?._handledGlobally) return;
      toast({
        title: "Sync Failed",
        description: mutationError.message || "Failed to sync parent journal voucher",
        variant: "destructive",
      });
    },
  });
  return {
    adjustmentReason,
    setAdjustmentReason,
    adjustmentReference,
    setAdjustmentReference,
    adjustmentConfirmed,
    setAdjustmentConfirmed,
    freightCreditorSelection,
    setFreightCreditorSelection,
    freightCreditorConfirmed,
    setFreightCreditorConfirmed,
    navigate,
    handleBack,
    toast,
    isFactory,
    poNumber,
    setPoNumber,
    currency,
    setCurrency,
    status,
    setStatus,
    items,
    setItems,
    freight,
    setFreight,
    surcharge,
    setSurcharge,
    fumigation,
    setFumigation,
    documentCharges,
    setDocumentCharges,
    discount,
    setDiscount,
    otherCharges,
    setOtherCharges,
    freightPaidBy,
    setFreightPaidBy,
    freightOwnAccountId,
    setFreightOwnAccountId,
    freightParentAccountId,
    setFreightParentAccountId,
    showItemSidebar,
    setShowItemSidebar,
    activeRow,
    setActiveRow,
    searchTerm,
    setSearchTerm,
    highlightedIndex,
    setHighlightedIndex,
    sidebarTop,
    setSidebarTop,
    focusIdRef,
    sidebarRef,
    containerRef,
    stockItems,
    po,
    isLoading,
    error,
    ledgerAccounts,
    parentFreightAccounts,
    isNew,
    refetchNextPo,
    isFetchingNextPo,
    updateMutation,
    syncParentJvMutation,
  };
}
