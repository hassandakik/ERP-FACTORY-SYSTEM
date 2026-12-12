import type { QueryFunctionContext } from "@tanstack/react-query";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { getQueryFn } from "@/lib/queryClient";
import type { NetProfitData } from "./NetProfitDetailsTypes";

const readReport = getQueryFn<NetProfitData>({ on401: "throw" });

/** A range compares two as-of reports for the same selected company. */
export async function loadNetProfitSnapshots(
  context: QueryFunctionContext,
  fromDate: string | undefined,
  periodEnd: string,
  includeReconciliation: boolean
): Promise<[NetProfitData, NetProfitData?]> {
  const scope = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(scope);
  context.signal.throwIfAborted();
  const fetchSnapshot = (date: string, baselineOpening = false) => {
    const params = new URLSearchParams({ stockAdjustments: "1" });
    if (includeReconciliation) params.set("reconcile", "1");
    if (baselineOpening) params.set("baselineOpening", "1");
    if (date) params.set("toDate", date);
    const url = "/api/stats/net-profit" + (params.size ? `?${params}` : "");
    return readReport({ ...context, queryKey: [url] });
  };
  const closing = await fetchSnapshot(periodEnd);
  assertCompanyReadSnapshot(scope);
  context.signal.throwIfAborted();
  if (!fromDate) return [closing];

  // The server admits one Net Profit calculation at a time. Only enqueue the
  // opening read when the closing read succeeds and the period is still active.
  const previous = new Date(`${fromDate}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const opening = await fetchSnapshot(previous.toISOString().slice(0, 10), true);
  assertCompanyReadSnapshot(scope);
  context.signal.throwIfAborted();
  return [closing, opening];
}
