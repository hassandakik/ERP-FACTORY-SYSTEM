import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock("../server/chat/reports/implementations/reportShardSupport", () => ({
  db: { execute: harness.execute },
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings: Array.from(strings), values }),
}));

import {
  phase5QueryTypes,
  phase5ReportShard,
} from "../server/chat/reports/implementations/financialStatementReportShard";
import { findReportImplementation } from "../server/chat/reports/implementations/reportImplementationRegistry";
import { schemaCompatibilityReportShard } from "../server/chat/reports/implementations/schemaCompatibilityReportShard";
import type { DataQueryContext } from "../server/chat/reports/types";

type ShardResult = {
  queryType?: string;
  noData?: boolean;
  summary?: string;
  table?: { rows: unknown[][] };
  stats?: unknown;
};

async function runShard(context: DataQueryContext): Promise<ShardResult> {
  return (await phase5ReportShard.run(context)) as ShardResult;
}

function ctx(queryType: string, extraParams: Record<string, unknown> = {}): DataQueryContext {
  const context: Partial<DataQueryContext> = {
    companyId: 7,
    params: { queryType, ...extraParams },
    dateFrom: "2026-09-01",
    dateTo: "2026-09-30",
    todayStr: "2026-09-17",
    todayDate: new Date("2026-09-17T00:00:00Z"),
    rowLimit: 50,
    fmt: (value: number) => `$${value.toFixed(2)}`,
    fmtDec: (value: number) => value.toFixed(2),
  };
  return context as DataQueryContext;
}

describe("Phase 33F phase 5 report shard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers the full phase-5 query family", () => {
    expect(phase5ReportShard.name).toBe("phase-5");
    expect(phase5QueryTypes).toEqual([
      "trial_balance",
      "purchase_order_detail",
      "container_cost_breakdown",
      "worker_document_expiry",
      "stock_transfers",
      "cash_flow_summary",
      "ledger_account_balance",
      "daily_report",
      "profit_by_location",
      "debit_note_summary",
    ]);
    expect(phase5ReportShard.queryTypes).toBe(phase5QueryTypes);
  });

  it("returns an actionable prompt before querying for a missing PO identifier", async () => {
    const po = await phase5ReportShard.run(ctx("purchase_order_detail"));
    expect(po).toEqual(
      expect.objectContaining({
        queryType: "purchase_order_detail",
        title: "Purchase Order Detail",
        summary: "Please specify a PO number.",
      })
    );
    expect(harness.execute).not.toHaveBeenCalled();
  });

  it("leaves the container cost breakdown to the schema-compatibility shard", async () => {
    expect(findReportImplementation("container_cost_breakdown")).toBe(schemaCompatibilityReportShard);
    expect(await phase5ReportShard.run(ctx("container_cost_breakdown"))).toBeUndefined();
    expect(harness.execute).not.toHaveBeenCalled();
  });

  it("builds a balanced trial-balance table and grand totals from scoped rows", async () => {
    const account = (id: number, name: string, account_type: string, code: string) => ({
      kind: "ledger",
      id,
      name,
      account_type,
      code,
      opening_balance: "0",
    });
    const moved = (target_id: number, period_debit: string, period_credit: string) => ({
      kind: "ledger",
      target_id,
      period_debit,
      period_credit,
    });
    harness.execute
      .mockResolvedValueOnce({ rows: [account(1, "Cash", "ASSET", "1000"), account(2, "Sales", "INCOME", "4000")] })
      .mockResolvedValueOnce({ rows: [moved(1, "125", "25"), moved(2, "5", "105")] });

    const result = await runShard(ctx("trial_balance"));
    expect(result.queryType).toBe("trial_balance");
    expect(result.noData).toBe(false);
    expect(result.table?.rows).toHaveLength(3);
    expect(result.table?.rows.at(-1)).toEqual(["", "GRAND TOTAL", "", "$130.00", "$130.00", "$0.00", "—"]);
    expect(result.stats).toEqual(
      expect.arrayContaining([
        { label: "Total Debits", value: "$130.00" },
        { label: "Total Credits", value: "$130.00" },
        { label: "Net", value: "$0.00", highlight: "positive" },
      ])
    );
  });

  it("reports a clean no-match result for unknown purchase orders", async () => {
    harness.execute.mockResolvedValueOnce({ rows: [] });
    const result = await runShard(ctx("purchase_order_detail", { containerNumber: "PO-MISSING" }));
    expect(result.summary).toBe('No PO found matching "PO-MISSING".');
    expect(harness.execute).toHaveBeenCalledOnce();
  });
});
