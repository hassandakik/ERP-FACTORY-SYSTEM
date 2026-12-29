import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  compareGlobalLedgerNames,
  getGlobalLedgerCatalogGroupIds,
  globalLedgerAccountKey,
  parseGlobalLedgerAccountKey,
  type LedgerPlacement,
  type GlobalLedgerGroupAction,
  type GlobalLedgerSelections,
} from "@shared/globalLedgerPolicy";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import { apiGet, apiSend } from "@/lib/api/request";
import { API } from "@/lib/api/endpoints";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { withPartyDisplayBalance, type Account } from "./agentStatementMath";
import { useGlobalLedgerStatement } from "./useGlobalLedgerStatement";
import { storedLegacyPins } from "./storedLegacyPins";
import { agentsText } from "@/i18n/catalog/agents";

type CatalogAccount = Account & { subType?: string | null; parentId?: number | null };
export interface LedgerCompany {
  id: number;
  name: string;
  canManage: boolean;
}
export interface GlobalAccount extends Account {
  sourceCompanyId: number;
  sourceCompanyName: string;
  canManage: boolean;
  groupId: string | null;
  groupName: string | null;
  isCatalogGroup?: boolean;
}
export interface GlobalLedgerAccess {
  userId: string;
  companies: LedgerCompany[];
  canManage: boolean;
}

export function fetchGlobalLedger<T>(url: string, signal?: AbortSignal): Promise<T> {
  return apiGet<T>(url, { cache: "no-store", signal });
}

const PINS_URL = API.globalLedger.pins.path;
const GROUPS_URL = API.globalLedger.groups.path;
const catalogUrl = (companyId: number) => `${API.globalLedger.root.path}/${companyId}/accounts`;

type CatalogResult = { data?: AccountsAllPayload<CatalogAccount>; isError: boolean };

/** Joins each required company's catalog with the shared pins and groups; failed catalogs contribute nothing. */
function buildGlobalAccounts({
  pickerId,
  requiredIds,
  catalogs,
  companies,
  pinGroups,
  groupNames,
  canManage,
}: {
  pickerId: number | null;
  requiredIds: number[];
  catalogs: CatalogResult[];
  companies: LedgerCompany[];
  pinGroups: Map<string, string | null>;
  groupNames: Map<string, string>;
  canManage: boolean;
}): GlobalAccount[] {
  return requiredIds.flatMap((id, i) => {
    const source = companies.find((c) => c.id === id);
    const query = catalogs[i];
    if (!source || !query?.data || query.isError) return [];
    const catalog = selectAccountsArray(query.data);
    const catalogGroupIds = getGlobalLedgerCatalogGroupIds(catalog);
    return catalog.flatMap((account) => {
      const key = globalLedgerAccountKey(id, account.type, account.accountId);
      if (id !== pickerId && !pinGroups.has(key)) return [];
      if (!parseGlobalLedgerAccountKey(key)) return [];
      const groupId = pinGroups.get(key) ?? null;
      return [
        {
          ...withPartyDisplayBalance(account),
          id: key,
          sourceCompanyId: id,
          sourceCompanyName: source.name,
          isCatalogGroup: account.type === "ledger" && catalogGroupIds.has(account.accountId),
          canManage: canManage && source.canManage,
          groupId,
          groupName: groupId ? (groupNames.get(groupId) ?? null) : null,
        },
      ];
    });
  });
}

type SharedChange =
  | { kind: "pin"; accountKey: string; pinned: boolean; groupId?: string | null }
  | { kind: "move"; accountKey: string; groupId: string | null; placement?: LedgerPlacement }
  | { kind: "group"; change: GlobalLedgerGroupAction };

function useGlobalLedgerPins(activeCompanyId: number, userId: string) {
  return useQuery({
    queryKey: [PINS_URL, activeCompanyId, userId],
    queryFn: ({ signal }) => fetchGlobalLedger<GlobalLedgerSelections>(PINS_URL, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: 30_000,
  });
}

function useSharedLedgerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: SharedChange) => {
      const result =
        change.kind === "pin"
          ? await apiSend<{ success: boolean }>("PUT", PINS_URL, {
              accountKey: change.accountKey,
              pinned: change.pinned,
              groupId: change.groupId ?? null,
            })
          : change.kind === "move"
            ? await apiSend<{ success: boolean }>("PATCH", PINS_URL, {
                accountKey: change.accountKey,
                groupId: change.groupId,
                placement: change.placement,
              })
            : await apiSend<{ success: boolean }>("PUT", GROUPS_URL, change.change);
      if (!result?.success) throw new Error(agentsText("agents.theSharedSelectionWas"));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [PINS_URL] });
    },
  });
}

/** Companies whose catalogs are needed: every pinned account's company plus the open picker's, sorted. */
function requiredCompanyIds(
  pins: { accountKey: string }[],
  companies: LedgerCompany[],
  pickerCompanyId: number | null
) {
  const companyIds = new Set(companies.map((c) => c.id));
  const wanted = [
    ...pins.map((pin) => Number(pin.accountKey.split(":")[0])),
    ...(pickerCompanyId === null ? [] : [pickerCompanyId]),
  ];
  return [...new Set(wanted)].filter((id) => companyIds.has(id)).sort((a, b) => a - b);
}

const sortAccounts = (a: GlobalAccount, b: GlobalAccount) =>
  compareGlobalLedgerNames(a.name, b.name) ||
  compareGlobalLedgerNames(a.sourceCompanyName, b.sourceCompanyName) ||
  a.id.localeCompare(b.id);

function useGlobalLedgerCatalogs(requiredIds: number[], activeCompanyId: number, userId: string) {
  return useQueries({
    queries: requiredIds.map((id) => ({
      queryKey: [catalogUrl(id), activeCompanyId, userId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchGlobalLedger<AccountsAllPayload<CatalogAccount>>(catalogUrl(id), signal),
      refetchOnMount: "always" as const,
      refetchInterval: 30_000,
      staleTime: 0,
      gcTime: 0,
    })),
  });
}

function splitGlobalAccounts(
  accounts: GlobalAccount[],
  pinSet: Map<string, number>,
  pickerCompanyId: number,
  selectedId: string | null
) {
  const pinned = accounts.filter((account) => pinSet.has(account.id)).sort(sortAccounts);
  pinned.sort((a, b) => (pinSet.get(a.id) ?? Infinity) - (pinSet.get(b.id) ?? Infinity));
  const selected = pinned.find((account) => account.id === selectedId) ?? null;
  // Hide chart-of-accounts group headings only from new selections. Keep all
  // previously saved pins (including legacy headings) and their group assignments.
  const available = accounts
    .filter(
      (account) =>
        account.sourceCompanyId === pickerCompanyId &&
        account.canManage &&
        !account.isCatalogGroup &&
        !pinSet.has(account.id)
    )
    .sort(sortAccounts);
  return { pinned, selected, available };
}

/** Saves shared pin, move and group changes, and imports this browser's earlier private pins on request. */
function useSharedLedgerChanges(
  storageKey: string,
  pinSet: Map<string, number>,
  canManage: boolean,
  mutableCompanies: Set<number>
) {
  const [legacyPins, setLegacyPins] = useState(() => storedLegacyPins(storageKey));
  const mutation = useSharedLedgerMutation();

  function forgetLegacyPin(id: string) {
    const next = storedLegacyPins(storageKey).filter((pin) => pin !== id);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Server selections remain authoritative. */
    }
    setLegacyPins((previous) => previous.filter((pin) => pin !== id));
  }

  async function updatePin(id: string, add: boolean, groupId: string | null = null) {
    if (!parseGlobalLedgerAccountKey(id)) throw new Error(agentsText("agents.invalidAccount"));
    await mutation.mutateAsync({ kind: "pin", accountKey: id, pinned: add, groupId });
    forgetLegacyPin(id);
  }

  const importablePins = legacyPins.filter((id) => mutableCompanies.has(Number(id.split(":")[0])));
  async function importPreviousSelections() {
    if (!canManage) throw new Error(agentsText("agents.youCannotChangeShared"));
    // Publish previous private selections only after an explicit user action.
    // Already-shared keys are not re-added or moved into another group.
    for (const id of importablePins) {
      if (pinSet.has(id)) forgetLegacyPin(id);
      else await updatePin(id, true);
    }
  }

  async function movePin(id: string, groupId: string | null, placement?: LedgerPlacement) {
    await mutation.mutateAsync({ kind: "move", accountKey: id, groupId, placement });
  }

  async function changeGroup(change: GlobalLedgerGroupAction) {
    await mutation.mutateAsync({ kind: "group", change });
  }

  return {
    saving: mutation.isPending,
    updatePin,
    movePin,
    changeGroup,
    legacyCount: importablePins.length,
    importPreviousSelections,
  };
}

export function useGlobalLedger(
  activeCompanyId: number,
  access: GlobalLedgerAccess,
  pickerCompanyId: number,
  pickerOpen: boolean,
  selectedId: string | null,
  period: PeriodFilterValue
) {
  const storageKey = "erp:global-ledger:pins:v1:" + access.userId;
  const pinsQuery = useGlobalLedgerPins(activeCompanyId, access.userId);
  const selections = pinsQuery.isError ? undefined : pinsQuery.data;
  const pins = selections?.pins ?? [];
  const groups = selections?.groups ?? [];
  const pinGroups = new Map(pins.map((pin) => [pin.accountKey, pin.groupId]));
  const groupNames = new Map(groups.map((group) => [group.id, group.name]));
  const companies = access.companies;
  const canManage = access.canManage && !!selections;
  const mutableCompanies = new Set(companies.filter((company) => company.canManage).map((company) => company.id));
  const pickerId = pickerOpen ? pickerCompanyId : null;
  const requiredIds = requiredCompanyIds(pins, companies, pickerId);
  const catalogs = useGlobalLedgerCatalogs(requiredIds, activeCompanyId, access.userId);
  const sources = { requiredIds, catalogs, companies, pinGroups, groupNames, canManage, pickerId };
  const accounts = buildGlobalAccounts(sources);
  const pinSet = new Map(pins.map((pin) => [pin.accountKey, pin.position ?? Number.MAX_SAFE_INTEGER]));
  const { pinned, selected, available } = splitGlobalAccounts(accounts, pinSet, pickerCompanyId, selectedId);
  const pickerQuery = catalogs[requiredIds.indexOf(pickerCompanyId)];

  const shared = useSharedLedgerChanges(storageKey, pinSet, canManage, mutableCompanies);
  const statement = useGlobalLedgerStatement(selected, activeCompanyId, access.userId, period);

  return {
    pins,
    groups,
    pinned,
    selected,
    available,
    statement,
    ...shared,
    canManage,
    loading: pinsQuery.isLoading || catalogs.some((query) => query.isLoading),
    loadError: pinsQuery.isError || catalogs.some((query) => query.isError),
    retry: () => {
      if (pinsQuery.isError) void pinsQuery.refetch();
      for (const query of catalogs) if (query.isError) void query.refetch();
    },
    pickerLoading: !!pickerQuery?.isLoading,
    pickerError: pickerQuery?.error?.message,
    unavailableCount: pins.length - pinned.length,
  };
}
