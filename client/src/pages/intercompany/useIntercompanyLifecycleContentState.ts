// Extracted from ./IntercompanyLifecycle.tsx to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { useEffect, useState } from "react";
import { formatUsd } from "@/lib/moneyDisplay";
import { useMutation, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { propertiesContainerIntercompanyText } from "@/i18n/propertiesContainerIntercompanyTranslations";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { API, newKey, dateNow, load } from "./useIntercompanyLifecycleContentStateHelpers";
import { intercompanyText } from "@/i18n/catalog/intercompany";
import { saveErrorToast } from "@/lib/saveErrorToast";
export { newKey } from "./useIntercompanyLifecycleContentStateHelpers";

function refreshIntercompanyQueries(companyId: number, physicalContainerId: number | undefined) {
  void queryClient.invalidateQueries({ queryKey: companyQueryKey(API, companyId) });
  void queryClient.invalidateQueries({ queryKey: ["/api/containers"] });
  if (physicalContainerId) void queryClient.invalidateQueries({ queryKey: [`/api/containers/${physicalContainerId}`] });
  void queryClient.invalidateQueries({
    queryKey: companyQueryKey("/api/intercompany-container-trading/linked-trades", companyId),
  });
  void queryClient.invalidateQueries({
    queryKey: companyQueryKey("/api/intercompany-container-trading/payments/relationships", companyId),
  });
}

export function useIntercompanyLifecycleContentState({
  physicalContainerId,
  embedded = false,
}: { physicalContainerId?: number; embedded?: boolean } = {}) {
  const { selectedCompany } = useCompany();
  const copy = propertiesContainerIntercompanyText(useApplicationLanguageCode());
  const companyId = Number(selectedCompany?.id || 0);
  const { toast } = useToast();
  const [selectedTradeId, setSelectedTradeId] = useState<number | null>(null);
  const [locationId, setLocationId] = useState("");
  const [date, setDate] = useState(dateNow);
  const [evidence, setEvidence] = useState("");
  const [arrivalVerified, setArrivalVerified] = useState(false);
  const [costVerified, setCostVerified] = useState(false);
  const [goodsNotReceived, setGoodsNotReceived] = useState(false);
  const [cashUnchanged, setCashUnchanged] = useState(false);
  const [redistributed, setRedistributed] = useState(false);
  const [receiptKey, setReceiptKey] = useState(newKey);
  const [cancelKey, setCancelKey] = useState(newKey);
  const [deleteBothConfirmed, setDeleteBothConfirmed] = useState(false);
  const [profitNettingConfirmed, setProfitNettingConfirmed] = useState(false);
  const query = useQuery({
    queryKey: companyQueryKey(API, companyId),
    enabled: companyId > 0,
    queryFn: () => load(companyId),
    retry: false,
  });
  const visibleTrades = physicalContainerId
    ? (query.data?.trades ?? []).filter((row) => row.physicalContainerId === physicalContainerId)
    : (query.data?.trades ?? []);
  const trade = visibleTrades.find((row) => row.tradeId === selectedTradeId);
  const buildUseQueryInput = () => ({
    queryKey: companyQueryKey(API + "/" + trade?.tradeId + "/receiving-options", companyId),
    enabled: Boolean(
      trade &&
      trade.state === "active" &&
      !trade.received &&
      !trade.canceled &&
      (selectedCompany?.companyType !== "properties" || ["Owner", "Developer"].includes(selectedCompany?.role ?? ""))
    ),
    queryFn: async () => {
      const response = await fetch(API + "/" + defined(trade, "intercompany trade").tradeId + "/receiving-options", {
        credentials: "include",
      });
      const value = await response.json().catch(() => ({ message: copy.receivingOptionsFailed }));
      if (!response.ok) throw new Error(value.message || copy.receivingOptionsFailed);
      return value;
    },
    retry: false,
  });
  const receivingOptions = useQuery<{
    destinationCompanyId: number;
    locations: Array<{ id: number; name: string }>;
    inventoryAccountId: number | null;
    inventoryAccountStatus: "ready" | "ambiguous" | "missing";
  }>(buildUseQueryInput());
  useEffect(() => {
    setSelectedTradeId(null);
    setLocationId("");
    setEvidence("");
    setArrivalVerified(false);
    setCostVerified(false);
    setGoodsNotReceived(false);
    setCashUnchanged(false);
    setRedistributed(false);
    setReceiptKey(newKey());
    setCancelKey(newKey());
    setDeleteBothConfirmed(false);
    setProfitNettingConfirmed(false);
  }, [companyId, physicalContainerId]);
  useEffect(() => {
    if (!physicalContainerId || !query.data) return;
    const matching = query.data.trades.find((row) => row.physicalContainerId === physicalContainerId);
    setSelectedTradeId(matching?.tradeId ?? null);
  }, [physicalContainerId, query.data]);
  const refresh = () => refreshIntercompanyQueries(companyId, physicalContainerId);
  const receive = useMutation({
    mutationFn: async () =>
      sendReceipt({ trade, receiptKey, date, locationId, receivingOptions, evidence, arrivalVerified, costVerified }),
    onSuccess: () => {
      toast({
        title: intercompanyText("intercompany.destinationErpInventoryReceive"),
        description: intercompanyText("intercompany.oneGitToInventory"),
      });
      setReceiptKey(newKey());
      setSelectedTradeId(null);
      setEvidence("");
      setArrivalVerified(false);
      setCostVerified(false);
      refresh();
    },
    onError: saveErrorToast(toast, { title: intercompanyText("intercompany.receiptNotPosted") }),
  });
  const cancel = useMutation({
    mutationFn: async () => sendCancellation({ trade, cancelKey, date, evidence, goodsNotReceived, cashUnchanged }),
    onSuccess: (result) => {
      toast({
        title: intercompanyText("intercompany.unreceivedInternalTradeCancele"),
        description: intercompanyText("intercompany.originalPurchasesAndCashRetained", {
          releasedCredit: formatUsd(result.releasedCredit),
        }),
      });
      setCancelKey(newKey());
      setSelectedTradeId(null);
      setEvidence("");
      setGoodsNotReceived(false);
      setCashUnchanged(false);
      setRedistributed(false);
      refresh();
    },
    onError: saveErrorToast(toast, { title: intercompanyText("intercompany.cancellationRefused") }),
  });
  const normalizeInternalProfit = useMutation({
    mutationFn: async () => {
      if (!trade || !profitNettingConfirmed)
        throw new Error(intercompanyText("intercompany.confirmTheAccountingNormalizat"));
      const response = await apiRequest("POST", API + "/" + trade.tradeId + "/normalize-internal-profit", {
        expectedVersion: trade.version,
        postingDate: date,
        confirmNoCashOrStockChange: true,
      });
      return response.json() as Promise<{ amount?: string; alreadyNetted: boolean }>;
    },
    onSuccess: (result) => {
      toast({
        title: result.alreadyNetted
          ? intercompanyText("intercompany.alreadyReconciled")
          : intercompanyText("intercompany.intercompanyAccountsNormalized"),
        description: result.alreadyNetted
          ? intercompanyText("intercompany.theTechnicalSalesAnd")
          : intercompanyText("intercompany.internalSalesAndCogs"),
      });
      setProfitNettingConfirmed(false);
      refresh();
      void queryClient.invalidateQueries({ queryKey: ["/api/accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/vouchers"] });
    },
    onError: saveErrorToast(toast, { title: intercompanyText("intercompany.accountingNormalizationRefused") }),
  });
  const deleteLinked = useMutation({
    mutationFn: async () => {
      if (!trade || !deleteBothConfirmed) throw new Error(intercompanyText("intercompany.confirmDeletionOfBoth"));
      const response = await apiRequest("POST", API + "/" + trade.tradeId + "/delete-linked", {
        expectedVersion: trade.version,
        confirmDeleteBothCompanies: true,
      });
      return response.json() as Promise<{ poIds: number[]; voucherIds: number[] }>;
    },
    onSuccess: (result) => {
      toast({
        title: intercompanyText("intercompany.linkedPurchaseOrdersDeleted"),
        description: intercompanyText("intercompany.countPosAndCount2Original", {
          count: result.poIds.length,
          count2: result.voucherIds.length,
        }),
      });
      setSelectedTradeId(null);
      setDeleteBothConfirmed(false);
      refresh();
      void queryClient.invalidateQueries({ queryKey: ["/api/purchase-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/vouchers"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/suppliers"] });
    },
    onError: saveErrorToast(toast, { title: intercompanyText("intercompany.linkedDeletionRefused") }),
  });
  const activeTradeState = () =>
    trade &&
    trade.state === "active" &&
    !trade.received &&
    !trade.canceled &&
    Boolean(receivingOptions.data?.inventoryAccountId) &&
    Boolean(receivingOptions.data?.locations.some((loc) => String(loc.id) === locationId)) &&
    locationId &&
    date &&
    evidence.trim().length >= 8;
  const canReceive = Boolean(activeTradeState() && arrivalVerified && costVerified && !receive.isPending);
  const getTradeState = () =>
    trade &&
    trade.state === "active" &&
    !trade.received &&
    !trade.canceled &&
    ["Owner", "Developer"].includes(selectedCompany?.role ?? "") &&
    !trade.pendingSharedAllocation &&
    (!trade.hasSharedInvoices || redistributed) &&
    evidence.trim().length >= 8;
  const canCancel = Boolean(getTradeState() && goodsNotReceived && cashUnchanged && date && !cancel.isPending);
  return {
    arrivalVerified,
    canCancel,
    canReceive,
    cancel,
    cashUnchanged,
    companyId,
    copy,
    costVerified,
    date,
    deleteBothConfirmed,
    deleteLinked,
    embedded,
    evidence,
    goodsNotReceived,
    locationId,
    normalizeInternalProfit,
    profitNettingConfirmed,
    query,
    receive,
    receivingOptions,
    redistributed,
    selectedCompany,
    setArrivalVerified,
    setCancelKey,
    setCashUnchanged,
    setCostVerified,
    setDate,
    setDeleteBothConfirmed,
    setEvidence,
    setGoodsNotReceived,
    setLocationId,
    setProfitNettingConfirmed,
    setReceiptKey,
    setRedistributed,
    setSelectedTradeId,
    trade,
    visibleTrades,
  };
}

async function sendCancellation({
  trade,
  cancelKey,
  date,
  evidence,
  goodsNotReceived,
  cashUnchanged,
}: {
  trade:
    | {
        tradeId: number;
        physicalContainerId: number;
        relationshipId: number;
        sourceCompanyId: number;
        destinationCompanyId: number;
        version: number;
        state: string;
        containerNumber: string;
        physicalStatus: string;
        landedCost: string;
        received: null | { id: number; date: string; locationId: number; voucherId: number };
        canceled: null | { id: number; date: string; releasedCredit: string };
        hasSharedInvoices: boolean;
        pendingSharedAllocation: boolean;
        accountingNetted: boolean;
      }
    | undefined;
  cancelKey: string;
  date: string;
  evidence: string;
  goodsNotReceived: boolean;
  cashUnchanged: boolean;
}) {
  if (!trade) throw new Error(intercompanyText("intercompany.selectALinkedContainer"));
  const response = await apiRequest("POST", API + "/" + trade.tradeId + "/cancel", {
    expectedVersion: trade.version,
    requestKey: cancelKey,
    postingDate: date,
    cancellationEvidence: evidence.trim(),
    reason: "Cancel unreceived linked trade",
    sharedChargeDecision: trade.hasSharedInvoices ? "redistributed" : "none",
    confirmGoodsNotReceived: goodsNotReceived,
    confirmNoRealCashReversal: cashUnchanged,
  });
  return response.json() as Promise<{ releasedCredit: string }>;
}

async function sendReceipt({
  trade,
  receiptKey,
  date,
  locationId,
  receivingOptions,
  evidence,
  arrivalVerified,
  costVerified,
}: {
  trade:
    | {
        tradeId: number;
        physicalContainerId: number;
        relationshipId: number;
        sourceCompanyId: number;
        destinationCompanyId: number;
        version: number;
        state: string;
        containerNumber: string;
        physicalStatus: string;
        landedCost: string;
        received: null | { id: number; date: string; locationId: number; voucherId: number };
        canceled: null | { id: number; date: string; releasedCredit: string };
        hasSharedInvoices: boolean;
        pendingSharedAllocation: boolean;
        accountingNetted: boolean;
      }
    | undefined;
  receiptKey: string;
  date: string;
  locationId: string;
  receivingOptions: UseQueryResult<
    {
      destinationCompanyId: number;
      locations: Array<{ id: number; name: string }>;
      inventoryAccountId: number | null;
      inventoryAccountStatus: "ready" | "ambiguous" | "missing";
    },
    Error
  >;
  evidence: string;
  arrivalVerified: boolean;
  costVerified: boolean;
}) {
  if (!trade) throw new Error(intercompanyText("intercompany.selectALinkedContainer"));
  const response = await apiRequest("POST", API + "/" + trade.tradeId + "/receive", {
    expectedVersion: trade.version,
    requestKey: receiptKey,
    postingDate: date,
    locationId: Number(locationId),
    inventoryAccountId: Number(receivingOptions.data?.inventoryAccountId),
    arrivalEvidence: evidence.trim(),
    reason: "Receive linked trade into destination inventory",
    confirmPhysicalArrival: arrivalVerified,
    confirmNoAdditionalUnpostedCharges: costVerified,
  });
  return response.json();
}
