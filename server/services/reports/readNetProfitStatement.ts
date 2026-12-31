import { companyBusinessDate } from "../accounting/companyBusinessDate";
import type { Request } from "express";
import { pool } from "../../db";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { readNetProfitStockValues } from "../inventory/stock-valuation/readNetProfitStockValues";
import { sectionDetails } from "../../routes/net-profit-excel-sheets/netProfitExcelSheetsComputeStats";
import { calculateNetPositionAsOf } from "../../helpers/calculateNetPositionAsOf";
import {
  computeBalancesFromEntries,
  computeStats,
  type NetProfitSheetContext,
} from "../../routes/net-profit-excel-sheets/netProfitExcelSheets";
import { computeNetProfitExcelFigures } from "../../routes/net-profit-excel/computeNetProfitExcelFigures";
import { projectNetProfitStatement } from "./netProfitStatementProjection";

type Scope = { companyId: number; startDate: string | null; endDate: string | null };
const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** One immutable active-company result on the canonical workbook calculation basis. */
export async function readNetProfitStatement(req: Request, scope: Scope) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await runWithPinnedDbClient(client, async () => {
      const start = scope.startDate ? new Date(`${scope.startDate}T00:00:00.000Z`) : null;
      const end = scope.endDate ? new Date(`${scope.endDate}T00:00:00.000Z`) : null;
      const figures = await computeNetProfitExcelFigures(req, {
        companyId: scope.companyId,
        startDate: start,
        endDate: end,
        periodLabel: scope.startDate || scope.endDate ? `${scope.startDate ?? ""}:${scope.endDate ?? ""}` : "All Time",
      });

      const today = await companyBusinessDate(scope.companyId);
      const { openingStockValue, closingStockValue } = await readNetProfitStockValues(figures);
      const context = {
        companyAccounts: figures.companyAccounts,
        importChargesIds: figures.importChargesIds,
        companyName: figures.companyName,
      } satisfies NetProfitSheetContext;
      const stats = computeStats(
        context,
        computeBalancesFromEntries(figures.allPeriodEntries),
        figures.totalSalesAll.toNumber(),
        openingStockValue,
        closingStockValue,
        false
      );
      const asOf = end && isoDate(end) < today ? isoDate(end) : today;
      const netPosition = await calculateNetPositionAsOf(scope.companyId, asOf);
      const projected = projectNetProfitStatement(stats, {
        companyId: scope.companyId,
        startDate: scope.startDate,
        endDate: scope.endDate,
        capturedAt: new Date().toISOString(),
        netPosition: netPosition.netPosition,
      });
      const sales = sectionDetails(
        context,
        computeBalancesFromEntries(figures.allPeriodEntries),
        "salesAccount",
        "credit"
      );
      return {
        ...projected,
        netProfit: stats.netProfit,
        rightPane: {
          ...projected.rightPane,
          salesAccounts: { total: stats.salesTotal, accounts: sales.details, ledgerTotal: sales.total },
        },
      };
    });
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
