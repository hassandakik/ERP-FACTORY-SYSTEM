import { useCompanyCustomersState } from "./useCompanyCustomersState";

export type LedgerLine = {
  key: string;
  txn?: ReturnType<typeof useCompanyCustomersState>["ledgerTxns"][number];
  dr: number;
  cr: number;
  balance: number;
};
