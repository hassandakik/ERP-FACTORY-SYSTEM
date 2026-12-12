import { and, eq, gt, inArray } from "drizzle-orm";
import { canonicalStockMovements, fiscalPeriodClosures, inventory, stockItems } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { loadBalanceRows, toPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { financialStatementCategory } from "../../accounting/unifiedAccountingFoundation";
import { boundedEvidence, exactAmount, MAX_EVIDENCE_ROWS } from "./cutoverAuditCore";

import { collectAuditPartitions } from "./collectAuditPartitions";
import { checkpointCutoverAudit } from "../cutoverAuditResources";

const limit = MAX_EVIDENCE_ROWS + 1;

export async function collectCutoverCompanyControls(tx: DbTransaction, companyId: number, asOf: string) {
  checkpointCutoverAudit();
  const ledger = (await loadBalanceRows(tx, { companyId, asOf })).map(toPartyBalance)
    .sort((a, b) => a.kind.localeCompare(b.kind) || (a.id ?? 0) - (b.id ?? 0));
  checkpointCutoverAudit();
  const pnl = (await loadBalanceRows(tx, { companyId, asOf, excludeFiscalClose: true }))
    .filter((row) => row.kind === "ledger")
    .map((row) => ({
      id: row.id, category: financialStatementCategory({ code: row.code, accountType: row.accountType }),
      movement: row.periodDebit.minus(row.periodCredit).toFixed(2),
    })).sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  checkpointCutoverAudit();
  const stock = boundedEvidence(await tx.select({
    id: inventory.id, companyId: inventory.companyId, locationId: inventory.locationId, stockItemId: inventory.stockItemId,
    quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue,
    uom: stockItems.uom,
  }).from(inventory).leftJoin(stockItems, and(eq(stockItems.id, inventory.stockItemId), eq(stockItems.companyId, companyId)))
    .where(eq(inventory.companyId, companyId)).orderBy(inventory.id).limit(limit), "inventory");
  const closedPeriods = await tx.select().from(fiscalPeriodClosures).where(eq(fiscalPeriodClosures.companyId, companyId)).orderBy(fiscalPeriodClosures.id);
  const sumSide = (values: string[], side: "debit" | "credit") =>
    values.reduce((sum, value) => {
      const amount = exactAmount(value);
      return side === "debit" && amount.gt(0) || side === "credit" && amount.lt(0) ? sum.plus(amount.abs()) : sum;
    }, exactAmount("0")).toFixed(2);
  const totals = {
    trialBalance: {
      openingDebit: sumSide(ledger.map((row) => row.masterOpening), "debit"),
      openingCredit: sumSide(ledger.map((row) => row.masterOpening), "credit"),
      movementDebit: ledger.reduce((sum, row) => sum.plus(exactAmount(row.periodDebit)), exactAmount("0")).toFixed(2),
      movementCredit: ledger.reduce((sum, row) => sum.plus(exactAmount(row.periodCredit)), exactAmount("0")).toFixed(2),
      historicalClosingDebit: sumSide(ledger.map((row) => row.historicalBaseClosing), "debit"),
      historicalClosingCredit: sumSide(ledger.map((row) => row.historicalBaseClosing), "credit"),
    },
    openingNet: ledger.reduce((sum, row) => sum.plus(exactAmount(row.masterOpening)), exactAmount("0")).toFixed(2),
    closingNet: ledger.reduce((sum, row) => sum.plus(exactAmount(row.historicalBaseClosing)), exactAmount("0")).toFixed(2),
    stockValue: stock.reduce((sum, row) => sum.plus(exactAmount(row.totalValue)), exactAmount("0")).toFixed(2),
    // Keep quantities by item/location/UOM; summing unlike UOMs is not meaningful.
    cashAndBankRows: ledger.filter((row) => row.kind === "bank" || /cash|bank/i.test(row.accountType ?? "")),
    pnlByClass: ["income", "expense", "cost_of_sales"].map((category) => ({
      category,
      movement: pnl.filter((row) => row.category === category).reduce((sum, row) => sum.plus(exactAmount(row.movement)), exactAmount("0")).toFixed(2),
    })),
  };
  return { companyId, ledger, pnl, stock, closedPeriods, totals };
}

export async function collectCutoverStockMovementEvidence(tx: DbTransaction, companyIds: number[], stockItemIds: number[]) {
  if (stockItemIds.length === 0) return [];
  if (stockItemIds.length > 15000) throw new Error("Stock movement evidence must be partitioned");
  return collectAuditPartitions("canonical stock movements", (after, size) => tx.select().from(canonicalStockMovements).where(and(
    inArray(canonicalStockMovements.companyId, companyIds), inArray(canonicalStockMovements.stockItemId, stockItemIds),
    gt(canonicalStockMovements.id, after)
  )).orderBy(canonicalStockMovements.id).limit(size), (row) => row.id);
}
