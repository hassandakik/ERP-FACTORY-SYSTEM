import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { globalLedgerAccountKey } from "@shared/globalLedgerPolicy";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import { readCompleteHistory } from "@/lib/readCompleteHistory";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { API } from "@/lib/api/endpoints";
import { apiGet } from "@/lib/api/request";
import {
  transactionsIncludingCustomerMemo,
  withPartyDisplayBalance,
  type Account,
  type Transaction,
} from "./agentStatementMath";

export interface LedgerCompany {
  id: number;
  name: string;
}
export interface GlobalAccount extends Account {
  sourceCompanyId: number;
  sourceCompanyName: string;
}
export interface GlobalLedgerAccess {
  userId: string;
  companies: LedgerCompany[];
}

export async function fetchGlobalLedger<T>(url: string, signal?: AbortSignal): Promise<T> {
  const scope = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(scope);
  // Through the shared read pipeline: session, app date, timeout and the API error shape.
  const value = await apiGet<T>(url, { signal, cache: "no-store" });
  assertCompanyReadSnapshot(scope);
  return value;
}

const catalogUrl = (companyId: number) => API.globalLedger.root.path + "/" + companyId + "/accounts";

const pinPattern = /^[1-9]\d*:(ledger|supplier|bank|fixedAsset|fixed-asset|employee|customer):[1-9]\d*$/;

function storedPins(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value)
      ? [...new Set(value.filter((v): v is string => typeof v === "string" && pinPattern.test(v)))]
      : [];
  } catch {
    return [];
  }
}

type StatementRow = { kind: "posted" | "memo"; row: Transaction; memoIndex: number | null };
type StatementMetadata = {
  opening: { balance: number; notInLedgerBefore?: string };
  postedCount: number;
  memoCount: number;
};
type CatalogQuery = { data?: AccountsAllPayload<Account>; isError: boolean };

function statementUrlFor(account: GlobalAccount): string {
  const type = account.type === "fixedAsset" ? "fixed-asset" : account.type;
  return `${API.globalLedger.root.path}/${account.sourceCompanyId}/${type}/${account.accountId}/transactions`;
}

/** Each statement row has one stable identity, so complete-history paging never repeats or drops one. */
function statementEntryKey(entry: StatementRow): string {
  if (entry.kind === "memo" && Number.isSafeInteger(entry.memoIndex) && entry.memoIndex! >= 0)
    return "memo:" + entry.memoIndex;
  if (entry.kind === "posted" && Number.isSafeInteger(Number(entry.row?.entryId)) && Number(entry.row.entryId) !== 0)
    return "posted:" + entry.row.entryId;
  throw new Error("Invalid statement row");
}

async function readGlobalStatement(account: GlobalAccount, period: PeriodFilterValue, signal: AbortSignal) {
  const params = new URLSearchParams();
  if (period.fromDate) params.set("startDate", period.fromDate);
  if (period.toDate) params.set("endDate", period.toDate);
  const { items, metadata } = await readCompleteHistory<StatementRow, StatementMetadata>(
    statementUrlFor(account) + "?" + params,
    account.sourceCompanyId,
    statementEntryKey,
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
}

function useGlobalStatement(
  selected: GlobalAccount | null,
  activeCompanyId: number,
  userId: string,
  period: PeriodFilterValue
) {
  const statementUrl = selected ? statementUrlFor(selected) : "";
  return useQuery({
    queryKey: [statementUrl, activeCompanyId, userId, period.fromDate, period.toDate, "complete"],
    enabled: !!selected,
    queryFn: ({ signal }) => {
      if (!selected) throw new Error("Select an account");
      return readGlobalStatement(selected, period, signal);
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchInterval: 30_000,
  });
}

/** Accounts each loaded catalog offers, keyed by their company-qualified Global Ledger id. */
function catalogAccounts(requiredIds: number[], companies: LedgerCompany[], catalogs: CatalogQuery[]) {
  return requiredIds.flatMap((id, i): GlobalAccount[] => {
    const source = companies.find((c) => c.id === id);
    const query = catalogs[i];
    if (!source || !query?.data || query.isError) return [];
    return selectAccountsArray(query.data)
      .filter((account) => pinPattern.test(globalLedgerAccountKey(id, account.type, account.accountId)))
      .map((account) => ({
        ...withPartyDisplayBalance(account),
        id: globalLedgerAccountKey(id, account.type, account.accountId),
        sourceCompanyId: id,
        sourceCompanyName: source.name,
      }));
  });
}

function usePins(userId: string) {
  const storageKey = "erp:global-ledger:pins:v1:" + userId;
  const [pins, setPins] = useState<string[]>(() => storedPins(storageKey));
  function updatePin(id: string, add: boolean) {
    if (!pinPattern.test(id)) throw new Error("Invalid account.");
    const current = storedPins(storageKey);
    const next = add ? [...new Set([...current, id])] : current.filter((pin) => pin !== id);
    localStorage.setItem(storageKey, JSON.stringify(next));
    setPins(next);
  }
  return { pins, updatePin };
}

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
  const { pins, updatePin } = usePins(access.userId);
  const companies = access.companies;
  const companyIds = new Set(companies.map((c) => c.id));
  const requiredIds = [
    ...new Set([...pins.map((pin) => Number(pin.split(":")[0])), ...(pickerOpen ? [pickerCompanyId] : [])]),
  ]
    .filter((id) => companyIds.has(id))
    .sort((a, b) => a - b);

  const catalogs = useQueries({
    queries: requiredIds.map((id) => ({
      queryKey: [catalogUrl(id), activeCompanyId, access.userId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchGlobalLedger<AccountsAllPayload<Account>>(catalogUrl(id), signal),
      refetchOnMount: "always" as const,
      refetchInterval: 30_000,
      staleTime: 0,
      gcTime: 0,
    })),
  });

  const accounts = catalogAccounts(requiredIds, companies, catalogs);
  const pinSet = new Set(pins);
  const pinned = accounts.filter((account) => pinSet.has(account.id));
  const selected = pinned.find((account) => account.id === selectedId) ?? null;
  const pickerQuery = catalogs[requiredIds.indexOf(pickerCompanyId)];
  const available = accounts.filter(
    (account) => account.sourceCompanyId === pickerCompanyId && !pinSet.has(account.id)
  );
  const statement = useGlobalStatement(selected, activeCompanyId, access.userId, period);

  return {
    pins,
    pinned,
    selected,
    available,
    statement,
    updatePin,
    loading: catalogs.some((query) => query.isLoading),
    loadError: catalogs.some((query) => query.isError),
    retry: () => {
      for (const query of catalogs) if (query.isError) void query.refetch();
    },
    pickerLoading: !!pickerQuery?.isLoading,
    pickerError: pickerQuery?.error?.message,
    unavailableCount: pins.length - pinned.length,
  };
}
