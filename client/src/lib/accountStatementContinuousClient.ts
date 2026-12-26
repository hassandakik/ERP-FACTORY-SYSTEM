import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "./companyCacheScope";
import { fetchContinuousJson, withContinuousCursor } from "./continuousListClient";
import { panelsText } from "@/i18n/catalog/panels";

export interface AccountStatementChunk<T> {
  transactions: T[];
  currencySummary?: unknown;
  preNetBalance: number;
  periodPreNetBalance: number;
  periodDebitTotal: number;
  periodCreditTotal: number;
  closingNetBalance: number;
  total: number;
  limit: number;
  asOfDate: string;
  startDate: string | null;
  endDate: string;
  continuous: true;
  chunkOpeningNet: number;
  hasMore: boolean;
  nextCursor: string | null;
}

const STATEMENT_CHUNK_SIZE = 250;

export async function fetchAccountStatementChunk<T>(
  baseUrl: string,
  cursor: string | null,
  signal?: AbortSignal
): Promise<AccountStatementChunk<T>> {
  const scope = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(scope);
  const chunk = await fetchContinuousJson<AccountStatementChunk<T>>(
    withContinuousCursor(baseUrl, { cursor, limit: STATEMENT_CHUNK_SIZE }),
    { signal, fallbackError: panelsText("panels.failedToLoadTransactions") }
  );
  assertCompanyReadSnapshot(scope);
  return chunk;
}
