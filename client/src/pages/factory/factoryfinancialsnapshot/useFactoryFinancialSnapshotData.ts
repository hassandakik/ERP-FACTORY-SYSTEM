// Extracted from ./useFactoryFinancialSnapshotModel.ts
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { CardKey, NetPositionData, PinnedRow, SnapshotData } from "./types";

function getFinancialSnapshotErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "An unexpected error occurred";
}

export function useFactoryFinancialSnapshotData() {
  const { toast } = useToast();
  // Pinning or unpinning accounts changes the company's saved snapshot layout; read-only roles only view it.
  const recordChanges = useExistingRecordChangeAccess();

  const [cashBankExpanded, setCashBankExpanded] = useState(false);
  const [agentExpanded, setAgentExpanded] = useState(false);
  const [freightExpanded, setFreightExpanded] = useState(false);
  const [supplierExpanded, setSupplierExpanded] = useState(false);
  const [customerExpanded, setCustomerExpanded] = useState(false);
  const [advanceExpanded, setAdvanceExpanded] = useState(false);

  const [pickerFor, setPickerFor] = useState<CardKey | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");

  const {
    data: snapshot,
    isLoading: loadingSnapshot,
    isFetching: fetchingSnapshot,
    refetch: refetchSnapshot,
    dataUpdatedAt: snapUpdated,
  } = useQuery<SnapshotData>({
    queryKey: ["/api/factory/financial-snapshot"],
    placeholderData: (prev) => prev,
    refetchInterval: visibleTabInterval(5 * 60_000),
  });

  const {
    data: netPosition,
    isLoading: loadingNP,
    isFetching: fetchingNP,
    refetch: refetchNP,
  } = useQuery<NetPositionData>({
    queryKey: ["/api/factory/net-position"],
    placeholderData: (prev) => prev,
    refetchInterval: visibleTabInterval(5 * 60_000),
  });

  const {
    data: agentAccounts,
    isLoading: loadingAgents,
    isFetching: fetchingAgents,
    refetch: refetchAgents,
  } = useQuery<PinnedRow[]>({
    queryKey: ["/api/agent-accounts"],
    placeholderData: (prev) => prev,
    refetchInterval: visibleTabInterval(5 * 60_000),
  });

  const { data: freightAccountRows, isLoading: loadingFreight } = useQuery<PinnedRow[]>({
    queryKey: ["/api/freight-accounts"],
    placeholderData: (prev) => prev,
  });

  const { data: cashbankPinned, isLoading: loadingCashbank } = useQuery<PinnedRow[]>({
    queryKey: ["/api/snapshot-pinned-accounts/cashbank"],
    placeholderData: (prev) => prev,
  });

  const { data: advancePinned, isLoading: loadingAdvancePinned } = useQuery<PinnedRow[]>({
    queryKey: ["/api/snapshot-pinned-accounts/advance"],
    placeholderData: (prev) => prev,
  });

  const addAccountMutation = useMutation({
    mutationFn: ({
      type,
      body,
    }: {
      type: CardKey;
      body: { accountId: string; accountType: string; accountName: string };
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (type === "agent") return apiRequest("POST", "/api/agent-accounts", body);
      if (type === "freight") return apiRequest("POST", "/api/freight-accounts", body);
      return apiRequest("POST", `/api/snapshot-pinned-accounts/${type}`, body);
    },
    onSuccess: (_data, { type }) => {
      if (type === "agent") void queryClient.invalidateQueries({ queryKey: ["/api/agent-accounts"] });
      else if (type === "freight") void queryClient.invalidateQueries({ queryKey: ["/api/freight-accounts"] });
      else void queryClient.invalidateQueries({ queryKey: [`/api/snapshot-pinned-accounts/${type as string}`] });
    },
    onError: (err: unknown) =>
      toast({ title: "Save failed", description: getFinancialSnapshotErrorMessage(err), variant: "destructive" }),
  });

  const removeAccountMutation = useMutation({
    mutationFn: ({ type, accountId }: { type: CardKey; accountId: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (type === "agent") return apiRequest("DELETE", `/api/agent-accounts/${encodeURIComponent(accountId)}`);
      if (type === "freight") return apiRequest("DELETE", `/api/freight-accounts/${encodeURIComponent(accountId)}`);
      return apiRequest("DELETE", `/api/snapshot-pinned-accounts/${type}/${encodeURIComponent(accountId)}`);
    },
    onSuccess: (_data, { type }) => {
      if (type === "agent") void queryClient.invalidateQueries({ queryKey: ["/api/agent-accounts"] });
      else if (type === "freight") void queryClient.invalidateQueries({ queryKey: ["/api/freight-accounts"] });
      else void queryClient.invalidateQueries({ queryKey: [`/api/snapshot-pinned-accounts/${type as string}`] });
    },
    onError: (err: unknown) =>
      toast({ title: "Delete failed", description: getFinancialSnapshotErrorMessage(err), variant: "destructive" }),
  });
  return {
    recordChanges,
    cashBankExpanded,
    setCashBankExpanded,
    agentExpanded,
    setAgentExpanded,
    freightExpanded,
    setFreightExpanded,
    supplierExpanded,
    setSupplierExpanded,
    customerExpanded,
    setCustomerExpanded,
    advanceExpanded,
    setAdvanceExpanded,
    pickerFor,
    setPickerFor,
    pickerSearch,
    setPickerSearch,
    snapshot,
    loadingSnapshot,
    fetchingSnapshot,
    refetchSnapshot,
    snapUpdated,
    netPosition,
    loadingNP,
    fetchingNP,
    refetchNP,
    agentAccounts,
    loadingAgents,
    fetchingAgents,
    refetchAgents,
    freightAccountRows,
    loadingFreight,
    cashbankPinned,
    loadingCashbank,
    advancePinned,
    loadingAdvancePinned,
    addAccountMutation,
    removeAccountMutation,
  };
}
