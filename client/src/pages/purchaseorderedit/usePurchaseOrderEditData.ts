// Extracted from ./usePurchaseOrderEditState.ts
import { useEditSourceQuery } from "@/hooks/use-edit-source-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { type ParentFreightAccount, fetchParentFreightAccounts } from "@/lib/api/parentFreightAccounts";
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
import { buildLinkedEditPayload, type PurchaseOrderUpdate } from "./purchaseOrderLinkedEdit";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog, purchaseordereditText } from "@/i18n/catalog/purchaseorderedit";

/** A linked edit changes both companies' orders, containers and accounts. */
function invalidateLinkedTradeQueries() {
  void queryClient.invalidateQueries({
    predicate: (q) =>
      typeof q.queryKey[0] === "string" &&
      /^\/api\/(purchase-orders|containers|ledger-accounts|daybook|suppliers|intercompany-container-trading)(\/|\?|$)/.test(
        q.queryKey[0]
      ),
  });
  void queryClient.invalidateQueries({ queryKey: ["/api/containers/active"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/intercompany-container-trading/linked-trades"] });
}

/** Whether a parent voucher was found and what it now holds. */
const parentSyncMessage = (data: { found?: boolean; intercoTotal?: unknown; message?: string } | undefined) => ({
  title: data?.found
    ? purchaseordereditText("purchaseorderedit.parentJvSynced")
    : purchaseordereditText("purchaseorderedit.noParentJvFound"),
  description:
    data?.message ??
    (data?.found
      ? purchaseordereditText("purchaseorderedit.updatedTo", { intercoTotal: String(data?.intercoTotal) })
      : purchaseordereditText("purchaseorderedit.noIntercoParentVoucher")),
  variant: data?.found ? ("default" as const) : ("destructive" as const),
});

export function usePurchaseOrderEditData() {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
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
  } = useEditSourceQuery<PurchaseOrder>({
    queryKey: [`/api/purchase-orders/${poId}`],
    enabled: !!poId,
  });

  const { data: ledgerAccounts } = useQuery<Array<{ id: number; name: string }>>({
    queryKey: [API.ledgerAccounts.picker.path],
    enabled: isFactory,
  });

  const { data: parentFreightAccounts } = useQuery<ParentFreightAccount[]>({
    queryKey: companyQueryKey("/api/purchase-orders/parent-freight-accounts", selectedCompany?.id),
    queryFn: fetchParentFreightAccounts,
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
    const resolveFreightPoCurrencyZmw = () =>
      setFreight((po.currency === "ZMW" ? po.nativeFreight : po.freight) || "0");
    resolveFreightPoCurrencyZmw();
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
  const updateMutation = useSaveAction({
    mutationFn: async (data: PurchaseOrderUpdate) => {
      const linked = po?.linkedEdit;
      // The form is refilled whenever `po` changes, so its version is the one on screen.
      if (!linked)
        return apiRequest("PATCH", `/api/purchase-orders/${poId}`, {
          ...data,
          ...(po?.editVersion ? { expectedVersion: po.editVersion } : {}),
        });
      if (!linked.editable || !po || (linked.originKind === "historical-po" && !adjustmentReason.trim()))
        throw new Error(purchaseordereditText("purchaseorderedit.verifiedOpenLinkedPo"));
      const payload = buildLinkedEditPayload(data, po, linked, {
        adjustmentReason,
        adjustmentReference,
        adjustmentConfirmed,
        freightCreditorSelection,
        freightCreditorConfirmed,
      });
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
    invalidate: [[`/api/purchase-orders/${poId}`], [API.vouchers.root.path], [API.containers.list.path]],
    success: {
      title: t("purchaseorderedit.purchaseOrderUpdated"),
      description: t("purchaseorderedit.thePurchaseOrderHas"),
    },
    onSaved: () => {
      if (po?.containerId) void queryClient.invalidateQueries({ queryKey: [`/api/containers/${po.containerId}`] });
      if (po?.linkedEdit) {
        invalidateLinkedTradeQueries();
        navigate(
          (selectedCompany?.companyType === "properties" ? "/properties" : "") + "/containers/" + po.containerId
        );
      } else navigate("/daybook");
    },
    errorTitle: t("purchaseorderedit.updateFailed"),
    errorFallback: t("purchaseorderedit.failedToUpdatePurchase"),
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
      toast(parentSyncMessage(data));
    },
    onError: (mutationError: ClientErrorLike) => {
      if (mutationError?._handledGlobally) return;
      toast({
        title: t("purchaseorderedit.syncFailed"),
        description: mutationError.message || t("purchaseorderedit.failedToSyncParent"),
        variant: "destructive" as const,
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
