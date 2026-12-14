import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  compareGlobalLedgerNames,
  getGlobalLedgerCatalogGroupIds,
  globalLedgerAccountKey,
  parseGlobalLedgerAccountKey,
  type GlobalLedgerGroupAction,
  type GlobalLedgerSelections,
} from "@shared/globalLedgerPolicy";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import { readCompleteHistory } from "@/lib/readCompleteHistory";
import { apiGet, apiSend } from "@/lib/api/request";
import { API } from "@/lib/api/endpoints";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import {
  transactionsIncludingCustomerMemo,
  withPartyDisplayBalance,
  type Account,
  type Transaction,
} from "./agentStatementMath";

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

function storedLegacyPins(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(value)) return [];
    return [
      ...new Set(
        value.flatMap((item) => {
          const parsed = parseGlobalLedgerAccountKey(item);
          return parsed ? [parsed.key] : [];
        })
      ),
    ];
  } catch {
    return [];
  }
}

type SharedChange =
  | { kind: "pin"; accountKey: string; pinned: boolean; groupId?: string | null }
  | { kind: "move"; accountKey: string; groupId: string | null }
  | { kind: "group"; change: GlobalLedgerGroupAction };

/** Only account identifiers are saved; financial data is always fetched from
 * the source company after the server checks current permissions. */
export function useGlobalLedger(
  activeCompanyId: number,
  access: GlobalLedgerAccess,
  pickerCompanyId: number,
  pickerOpen: boolean,
  selectedId: string | null,
  period: PeriodFilterValue
) {
  const storageKey = "erp:global-ledger:pins:v1:" + access.userId;
  const [legacyPins, setLegacyPins] = useState(() => storedLegacyPins(storageKey));
  const queryClient = useQueryClient();
  const pinsQuery = useQuery({
    queryKey: [PINS_URL, activeCompanyId, access.userId],
    queryFn: ({ signal }) => fetchGlobalLedger<GlobalLedgerSelections>(PINS_URL, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: 10_000,
  });
  const selections = pinsQuery.isError ? undefined : pinsQuery.data;
  const pins = selections?.pins ?? [];
  const groups = selections?.groups ?? [];
  const pinGroups = new Map(pins.map((pin) => [pin.accountKey, pin.groupId]));
  const groupNames = new Map(groups.map((group) => [group.id, group.name]));
  const companies = access.companies;
  const canManage = access.canManage && !!selections;
  const mutableCompanies = new Set(companies.filter((company) => company.canManage).map((company) => company.id));
  const companyIds = new Set(companies.map((c) => c.id));
  const requiredIds = [
    ...new Set([...pins.map((pin) => Number(pin.accountKey.split(":")[0])), ...(pickerOpen ? [pickerCompanyId] : [])]),
  ]
    .filter((id) => companyIds.has(id))
    .sort((a, b) => a - b);

  const catalogs = useQueries({
    queries: requiredIds.map((id) => ({
      queryKey: [catalogUrl(id), activeCompanyId, access.userId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchGlobalLedger<AccountsAllPayload<CatalogAccount>>(catalogUrl(id), signal),
      refetchOnMount: "always" as const,
      refetchInterval: 30_000,
      staleTime: 0,
      gcTime: 0,
    })),
  });

  const accounts: GlobalAccount[] = requiredIds.flatMap((id, i) => {
    const source = companies.find((c) => c.id === id);
    const query = catalogs[i];
    if (!source || !query?.data || query.isError) return [];
    const catalog = selectAccountsArray(query.data);
    const catalogGroupIds = getGlobalLedgerCatalogGroupIds(catalog);
    return catalog.flatMap((account) => {
      const key = globalLedgerAccountKey(id, account.type, account.accountId);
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
  const pinSet = new Set(pins.map((pin) => pin.accountKey));
  const sortAccounts = (a: GlobalAccount, b: GlobalAccount) =>
    compareGlobalLedgerNames(a.name, b.name) ||
    compareGlobalLedgerNames(a.sourceCompanyName, b.sourceCompanyName) ||
    a.id.localeCompare(b.id);
  const pinned = accounts.filter((account) => pinSet.has(account.id)).sort(sortAccounts);
  const selected = pinned.find((account) => account.id === selectedId) ?? null;
  const pickerQuery = catalogs[requiredIds.indexOf(pickerCompanyId)];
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

  const mutation = useMutation({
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
              })
            : await apiSend<{ success: boolean }>("PUT", GROUPS_URL, change.change);
      if (!result?.success) throw new Error("The shared selection was not confirmed by the server.");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [PINS_URL] });
    },
  });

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
    if (!parseGlobalLedgerAccountKey(id)) throw new Error("Invalid account.");
    await mutation.mutateAsync({ kind: "pin", accountKey: id, pinned: add, groupId });
    forgetLegacyPin(id);
  }

  const importablePins = legacyPins.filter((id) => mutableCompanies.has(Number(id.split(":")[0])));
  async function importPreviousSelections() {
    if (!canManage) throw new Error("You cannot change shared selections.");
    // Publish previous private selections only after an explicit user action.
    // Already-shared keys are not re-added or moved into another group.
    for (const id of importablePins) {
      if (pinSet.has(id)) forgetLegacyPin(id);
      else await updatePin(id, true);
    }
  }

  async function movePin(id: string, groupId: string | null) {
    await mutation.mutateAsync({ kind: "move", accountKey: id, groupId });
  }

  async function changeGroup(change: GlobalLedgerGroupAction) {
    await mutation.mutateAsync({ kind: "group", change });
  }

  const type = selected?.type === "fixedAsset" ? "fixed-asset" : selected?.type;
  const statementUrl = selected
    ? API.globalLedger.root.path +
      "/" +
      selected.sourceCompanyId +
      "/" +
      type +
      "/" +
      selected.accountId +
      "/transactions"
    : "";
  const statement = useQuery({
    queryKey: [statementUrl, activeCompanyId, access.userId, period.fromDate, period.toDate, "complete"],
    enabled: !!selected,
    queryFn: async ({ signal }) => {
      if (!selected) throw new Error("Select an account");
      const params = new URLSearchParams();
      if (period.fromDate) params.set("startDate", period.fromDate);
      if (period.toDate) params.set("endDate", period.toDate);
      type Row = { kind: "posted" | "memo"; row: Transaction; memoIndex: number | null };
      type Metadata = {
        opening: { balance: number; notInLedgerBefore?: string };
        postedCount: number;
        memoCount: number;
      };
      const { items, metadata } = await readCompleteHistory<Row, Metadata>(
        statementUrl + "?" + params,
        selected.sourceCompanyId,
        (entry) => {
          if (entry.kind === "memo" && Number.isSafeInteger(entry.memoIndex) && entry.memoIndex! >= 0)
            return "memo:" + entry.memoIndex;
          if (
            entry.kind === "posted" &&
            Number.isSafeInteger(Number(entry.row?.entryId)) &&
            Number(entry.row.entryId) !== 0
          )
            return "posted:" + entry.row.entryId;
          throw new Error("Invalid statement row");
        },
        signal
      );
      const posted = items.filter((entry) => entry.kind === "posted").map((entry) => entry.row);
      const memo = items.filter((entry) => entry.kind === "memo").map((entry) => entry.row);
      if (
        !metadata ||
        !Number.isFinite(metadata.opening?.balance) ||
        metadata.postedCount !== posted.length ||
        metadata.memoCount !== memo.length
      )
        throw new Error("Incomplete statement totals");
      return {
        transactions: transactionsIncludingCustomerMemo({ transactions: posted, notInLedger: { rows: memo } }),
        opening: metadata.opening,
      };
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchInterval: 30_000,
  });

  return {
    pins,
    groups,
    pinned,
    selected,
    available,
    statement,
    updatePin,
    movePin,
    changeGroup,
    canManage,
    saving: mutation.isPending,
    legacyCount: importablePins.length,
    importPreviousSelections,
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
