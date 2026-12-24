/** Asks the chat's report engine a question over the first half of 2026, as the assistant does. */
import { runDataQuery, type DataQueryContext, type DataQueryResult } from "../../server/chat/reports";

export type ReportTable = { stats: Record<string, unknown>; rows: unknown[][]; result: NonNullable<DataQueryResult> };

export async function askReport(
  companyId: number,
  queryType: string,
  params: Record<string, unknown> = {},
  over: Partial<DataQueryContext> = {}
): Promise<ReportTable> {
  const result = await runDataQuery({
    companyId,
    params: { queryType, ...params },
    dateFrom: "2026-01-01",
    dateTo: "2026-06-30",
    todayStr: "2026-06-30",
    todayDate: new Date("2026-06-30T00:00:00Z"),
    thisMonthStart: "2026-06-01",
    lastMonthStart: "2026-05-01",
    lastMonthEnd: "2026-05-31",
    rowLimit: 20,
    userMessage: "",
    fmt: (n) => n.toFixed(2),
    fmtDec: (n) => n.toFixed(3),
    ...over,
  });
  if (!result) throw new Error(`No report for ${queryType}`);
  const table = result.table as { rows: unknown[][] } | undefined;
  const stats = (result.stats ?? []) as { label: string; value: unknown }[];
  return { result, rows: table?.rows ?? [], stats: Object.fromEntries(stats.map((s) => [s.label, s.value])) };
}
