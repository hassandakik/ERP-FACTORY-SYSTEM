import type { Request, Response } from "express";
import { pool, db } from "../../db";
import { storage } from "../../storage";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { sumMoney, toMoney } from "../../lib/money";
import { companyStockValue } from "../inventory/stock-valuation/stockValuation";
import { calculateNetPositionAsOf } from "../../helpers/calculateNetPositionAsOf";
import {
  computeBalancesFromEntries,
  computeStats,
  type NetProfitSheetContext,
} from "../../routes/net-profit-excel-sheets/netProfitExcelSheets";
import { computeNetProfitFigures } from "../../routes/net-profit-excel/computeNetProfitExcelFigures";
import { projectNetProfitStatement } from "./netProfitStatementProjection";

type Scope = { companyId: number; startDate: string | null; endDate: string | null };
const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** One immutable active-company result on the canonical workbook calculation basis. */
export async function readNetProfitStatement(req: Request, res: Response, scope: Scope) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await runWithPinnedDbClient(client, async () => {
      const start = scope.startDate ? new Date(`${scope.startDate}T00:00:00.000Z`) : null;
      const end = scope.endDate ? new Date(`${scope.endDate}T00:00:00.000Z`) : null;
      const figures = await computeNetProfitFigures(req, res, {
        companyId: scope.companyId,
        startDate: start,
        endDate: end,
        periodLabel: scope.startDate || scope.endDate ? `${scope.startDate ?? ""}:${scope.endDate ?? ""}` : "All Time",
      });
      if (figures.done) throw new Error("NET_PROFIT_SCOPE_UNAVAILABLE");

      const today = isoDate(new Date());
      let openingStock = 0;
      if (!figures.ledgerStock) {
        if (start) {
          const eve = new Date(start);
          eve.setUTCDate(eve.getUTCDate() - 1);
          openingStock = Number(await companyStockValue(db, scope.companyId, isoDate(eve)));
        } else {
          const items = await storage.getAllStockItems(scope.companyId);
          openingStock = sumMoney(items.map((item) => item.openingValue)).toNumber();
        }
      }
      const closingAsOf = end && isoDate(end) < today ? isoDate(end) : null;
      const closingStock = figures.ledgerStock
        ? 0
        : toMoney(await companyStockValue(db, scope.companyId, closingAsOf)).toNumber();
      const stats = computeStats(
        {
          companyAccounts: figures.companyAccounts,
          importChargesIds: figures.importChargesIds,
          companyName: figures.companyName,
        } satisfies NetProfitSheetContext,
        computeBalancesFromEntries(figures.allPeriodEntries),
        figures.totalSalesAll.toNumber(),
        openingStock,
        closingStock,
        false
      );
      const asOf = end && isoDate(end) < today ? isoDate(end) : today;
      const netPosition = await calculateNetPositionAsOf(scope.companyId, asOf);
      return projectNetProfitStatement(stats, {
        companyId: scope.companyId,
        startDate: scope.startDate,
        endDate: scope.endDate,
        capturedAt: new Date().toISOString(),
        netPosition: netPosition.netPosition,
      });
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
