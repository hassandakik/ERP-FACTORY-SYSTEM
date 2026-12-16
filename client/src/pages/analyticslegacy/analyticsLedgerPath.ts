import type { AppMode } from "@/lib/factoryApi";

export function analyticsLedgerPath(mode: AppMode, accountId: number) {
  const prefix = mode === "properties" ? "/properties" : "";
  return `${prefix}/ledger-monthly/${accountId}`;
}
