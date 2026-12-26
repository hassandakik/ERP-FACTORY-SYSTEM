import { useQuery } from "@tanstack/react-query";
import { readCompleteHistory } from "@/lib/readCompleteHistory";
import { API } from "@/lib/api/endpoints";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { transactionsIncludingCustomerMemo, type Transaction } from "./agentStatementMath";
import type { GlobalAccount } from "./useGlobalLedger";
import { agentsText } from "@/i18n/catalog/agents";

type StatementRow = { kind: "posted" | "memo"; row: Transaction; memoIndex: number | null };
type StatementMetadata = {
  opening: { balance: number; notInLedgerBefore?: string };
  postedCount: number;
  memoCount: number;
};

function statementRowKey(entry: StatementRow): string {
  if (entry.kind === "memo" && entry.memoIndex != null && Number.isSafeInteger(entry.memoIndex) && entry.memoIndex >= 0)
    return "memo:" + entry.memoIndex;
  if (entry.kind === "posted" && Number.isSafeInteger(Number(entry.row?.entryId)) && Number(entry.row.entryId) !== 0)
    return "posted:" + entry.row.entryId;
  throw new Error(agentsText("agents.invalidStatementRow"));
}

export function globalLedgerStatementUrl(selected: GlobalAccount | null): string {
  if (!selected) return "";
  const type = selected.type === "fixedAsset" ? "fixed-asset" : selected.type;
  return [API.globalLedger.root.path, selected.sourceCompanyId, type, selected.accountId, "transactions"].join("/");
}

/** Reads every statement page and refuses a chain whose counts do not match the server totals. */
async function readGlobalLedgerStatement(
  statementUrl: string,
  selected: GlobalAccount,
  period: PeriodFilterValue,
  signal: AbortSignal
) {
  const params = new URLSearchParams();
  if (period.fromDate) params.set("startDate", period.fromDate);
  if (period.toDate) params.set("endDate", period.toDate);
  const { items, metadata } = await readCompleteHistory<StatementRow, StatementMetadata>(
    statementUrl + "?" + params,
    selected.sourceCompanyId,
    statementRowKey,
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
    throw new Error(agentsText("agents.incompleteStatementTotals"));
  return {
    transactions: transactionsIncludingCustomerMemo({ transactions: posted, notInLedger: { rows: memo } }),
    opening: metadata.opening,
  };
}

export function useGlobalLedgerStatement(
  selected: GlobalAccount | null,
  activeCompanyId: number,
  userId: string,
  period: PeriodFilterValue
) {
  const statementUrl = globalLedgerStatementUrl(selected);
  return useQuery({
    queryKey: [statementUrl, activeCompanyId, userId, period.fromDate, period.toDate, "complete"],
    enabled: !!selected,
    queryFn: ({ signal }) => {
      if (!selected) throw new Error(agentsText("agents.selectAnAccount"));
      return readGlobalLedgerStatement(statementUrl, selected, period, signal);
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchInterval: 30_000,
  });
}
