// Extracted from ./useFactoryFinancialSnapshotModel.ts
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { CardKey, NetPositionData, PinnedRow, SnapshotData } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";
import { useSaveAction } from "@/hooks/use-save-action";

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

  const addAccountMutation = useSaveAction({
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
    invalidate: (_data, { type }) => [[PINS[type]]],
    waitForRefresh: true,
    errorTitle: t("factory-books.saveFailed"),
    errorText: (err) => getFinancialSnapshotErrorMessage(err),
  });

  const removeAccountMutation = useSaveAction({
    mutationFn: ({ type, accountId }: { type: CardKey; accountId: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("DELETE", `${PINS[type]}/${encodeURIComponent(accountId)}`);
    },
    invalidate: (_data, { type }) => [[PINS[type]]],
    waitForRefresh: true,
    errorTitle: t("factory-books.deleteFailed"),
    errorText: (err) => getFinancialSnapshotErrorMessage(err),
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
