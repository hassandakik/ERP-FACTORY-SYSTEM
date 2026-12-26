// Extracted from ./Agents.tsx
import { useAgentLedger } from "./useAgentLedger";
import { agentsText } from "@/i18n/catalog/agents";

export function buildStatementError(
  transactionsQuery: ReturnType<typeof useAgentLedger>["transactionsQuery"],
  openingBalanceFailed: boolean
) {
  return transactionsQuery.isError
    ? (transactionsQuery.error?.message ?? agentsText("agents.couldNotLoadStatement"))
    : openingBalanceFailed
      ? agentsText("agents.couldNotLoadThe")
      : undefined;
}
