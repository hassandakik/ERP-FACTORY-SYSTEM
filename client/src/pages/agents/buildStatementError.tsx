// Extracted from ./Agents.tsx
import { useAgentLedger } from "./useAgentLedger";

export function buildStatementError(
  transactionsQuery: ReturnType<typeof useAgentLedger>["transactionsQuery"],
  openingBalanceFailed: boolean
) {
  return transactionsQuery.isError
    ? (transactionsQuery.error?.message ?? "Could not load statement transactions")
    : openingBalanceFailed
      ? "Could not load the opening balance"
      : undefined;
}
