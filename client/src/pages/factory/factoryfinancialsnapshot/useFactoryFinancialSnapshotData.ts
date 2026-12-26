// Extracted from ./useFactoryFinancialSnapshotModel.ts
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { CardKey, NetPositionData, PinnedRow, SnapshotData } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

/** Where each card keeps its pinned accounts. */
const PINS: Record<CardKey, string> = {
  agent: "/api/agent-accounts",
  freight: "/api/freight-accounts",
  cashbank: "/api/snapshot-pinned-accounts/cashbank",
  advance: "/api/snapshot-pinned-accounts/advance",
};

function getFinancialSnapshotErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : factoryBooksText("factory-books.anUnexpectedErrorOccurred");
}

export function useFactoryFinancialSnapshotData() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { toast } = useToast();
  // Pinning or unpinning accounts changes the company's saved snapshot layout; read-only roles only view it.
  const recordChanges = useExistingRecordChangeAccess();

  const sections = useSnapshotSections();

  const [pickerFor, setPickerFor] = useState<CardKey | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");

  const live = { refetchInterval: visibleTabInterval(5 * 60_000) };
  const snapshotQuery = useQuery<SnapshotData>({ queryKey: ["/api/factory/financial-snapshot"], ...live });
  const netPositionQuery = useQuery<NetPositionData>({ queryKey: ["/api/factory/net-position"], ...live });
  const agentQuery = useQuery<PinnedRow[]>({ queryKey: [PINS.agent], ...live });
  const freightQuery = useQuery<PinnedRow[]>({ queryKey: [PINS.freight] });
  const cashbankQuery = useQuery<PinnedRow[]>({ queryKey: [PINS.cashbank] });
  const advanceQuery = useQuery<PinnedRow[]>({ queryKey: [PINS.advance] });
  const queries = [snapshotQuery, netPositionQuery, agentQuery, freightQuery, cashbankQuery, advanceQuery];

  const addAccountMutation = useMutation({
    mutationFn: ({
      type,
      body,
    }: {
      type: CardKey;
      body: { accountId: string; accountType: string; accountName: string };
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("POST", PINS[type], body);
    },
    onSuccess: (_data, { type }) => queryClient.invalidateQueries({ queryKey: [PINS[type]] }),
    onError: (err: unknown) =>
      toast({
        title: t("factory-books.saveFailed"),
        description: getFinancialSnapshotErrorMessage(err),
        variant: "destructive",
      }),
  });

  const removeAccountMutation = useMutation({
    mutationFn: ({ type, accountId }: { type: CardKey; accountId: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("DELETE", `${PINS[type]}/${encodeURIComponent(accountId)}`);
    },
    onSuccess: (_data, { type }) => queryClient.invalidateQueries({ queryKey: [PINS[type]] }),
    onError: (err: unknown) =>
      toast({
        title: t("factory-books.deleteFailed"),
        description: getFinancialSnapshotErrorMessage(err),
        variant: "destructive",
      }),
  });
  return {
    recordChanges,
    sections,
    pickerFor,
    setPickerFor,
    pickerSearch,
    setPickerSearch,
    snapshot: snapshotQuery.data,
    loadingSnapshot: snapshotQuery.isLoading,
    snapUpdated: snapshotQuery.dataUpdatedAt,
    netPosition: netPositionQuery.data,
    agentAccounts: agentQuery.data,
    freightAccountRows: freightQuery.data,
    cashbankPinned: cashbankQuery.data,
    advancePinned: advanceQuery.data,
    isLoading: queries.some((query) => query.isLoading),
    isFetching: queries.some((query) => query.isFetching),
    isError: queries.some((query) => query.isError),
    refetchAll: () => queries.forEach((query) => void query.refetch()),
    addAccountMutation,
    removeAccountMutation,
  };
}

/** Which cards of the snapshot are open. */
function useSnapshotSections() {
  const [cashBankExpanded, setCashBankExpanded] = useState(false);
  const [agentExpanded, setAgentExpanded] = useState(false);
  const [freightExpanded, setFreightExpanded] = useState(false);
  const [supplierExpanded, setSupplierExpanded] = useState(false);
  const [customerExpanded, setCustomerExpanded] = useState(false);
  const [advanceExpanded, setAdvanceExpanded] = useState(false);
  return {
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
  };
}
