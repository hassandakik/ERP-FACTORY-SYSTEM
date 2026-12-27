/**
 * factoryBaleExportRoutes: FactoryProductionValueReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { toMoney, type MoneyInput } from "../../../lib/money";
import { productionValueReportStep } from "./productionValueReportStep";
import { computeProductionValueTotals } from "./computeProductionValueTotals";
import { summarizeProductionValueReport } from "./summarizeProductionValueReport";
import { runningTableBalanceField } from "../../../services/factory/bale-exports/readRollingTableBalance";

export function registerFactoryProductionValueReportRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // 8. Daily Production Value Report
  // ───────────────────────────────────────────────
  app.get("/api/factory/production-value-report", requireAuth, async (req: Request, res: Response) => {
    try {
      const reportInputs = await productionValueReportStep({ req, res });
      if (reportInputs.done) return reportInputs.value;
      const { from, to, hideReportCosts, valuationMode, linkedBatchRows } = reportInputs;
      const valueTotals = await computeProductionValueTotals({ reportInputs });
      const {
        totalBales,
        totalBaleWeightKg,
        totalProductionValue,
        totalWipersQty,
        totalWipersKg,
        totalGarbageQty,
        totalGarbageKg,
        totalWgWeightKg,
        totalWgValue,
        correctedBatchRows,
        totalMixWeightKg,
        periodOnTableKg,
        totalMixCost,
        blendedCostPerKg,
        balanceWeightKg,
        balanceCostPerKg,
        balanceValue,
        missingSelectedPriceBales,
        missingCostPriceBales,
        missingSellingPriceBales,
      } = valueTotals;
      const reportSummary = await summarizeProductionValueReport({ reportInputs, valueTotals });
      const {
        safeProductRows,
        safeCategoryRows,
        safeWgRows,
        safeWgProductRows,
        safeBatchRows,
        filteredTable,
        weightCost,
        statusValue,
        profitValue,
        profitMarginPct,
        kgDiff,
        safeSupplierMixBreakdown,
      } = reportSummary;
      const resolveRawMaterial = () => ({
        totalBatches: correctedBatchRows.length,
        totalWeightKg: totalMixWeightKg,
        onTableKg: periodOnTableKg,
        totalCost: hideReportCosts ? 0 : totalMixCost,
        blendedCostPerKg: hideReportCosts ? 0 : blendedCostPerKg,
        batches: safeBatchRows,
      });
      const resolveProduction = () => ({
        totalBales: totalBales,
        totalWeightKg: totalBaleWeightKg,
        totalValue: hideReportCosts ? 0 : totalProductionValue,
        byProduct: safeProductRows,
        byCategory: safeCategoryRows,
        linkedBatches: linkedBatchWeights(linkedBatchRows),
      });
      const resolveWipersGarbage = () => ({
        totalWipersQty: totalWipersQty,
        totalWipersKg: totalWipersKg,
        totalGarbageQty: totalGarbageQty,
        totalGarbageKg: totalGarbageKg,
        totalWeightKg: totalWgWeightKg,
        totalValue: hideReportCosts ? 0 : totalWgValue,
        rows: safeWgRows,
        products: safeWgProductRows,
      });
      res.json({
        ...(await runningTableBalanceField(req.query.view, hideReportCosts, reportInputs.companyId, to)),
        from: getFrom(from),
        to: to || null,
        costsHidden: hideReportCosts,
        valuationMode: valuationMode,
        // Wave 11: the report's bale values are catalogue prices per bale — the
        // production (selling) value of what was produced — never the bales'
        // cost, which is factory_bales.total_cost (USD material cost).
        valueBasis: "selling-value-catalogue-price-per-bale",
        production: resolveProduction(),
        wipersGarbage: resolveWipersGarbage(),
        rawMaterial: resolveRawMaterial(),
        // Original overall as-of balance: unchanged and independent of the start filter.
        balanceOnTable: getBalanceOnTable(balanceWeightKg, hideReportCosts, balanceCostPerKg, balanceValue),
        // Selected period's net physical movement, not today's ACTIVE-only
        // original batches. A drawdown is identified explicitly on the card.
        filteredBalanceOnTable: getFilteredBalanceOnTable(filteredTable, hideReportCosts),
        summary: {
          // Keep batchCost as a compatibility alias for older clients. It now carries the
          // same value as Weight Cost; new clients should read weightCost.
          batchCost: hideReportCosts ? 0 : weightCost,
          weightCost: hideReportCosts ? 0 : weightCost,
          productionValue: hideReportCosts ? 0 : totalProductionValue,
          statusValue: hideReportCosts ? 0 : statusValue,
          costValue: hideReportCosts ? 0 : reportInputs.totalProductionCostValue,
          sellingValue: hideReportCosts ? 0 : reportInputs.totalSellingValue,
          remainingMaterialValue: hideReportCosts ? 0 : balanceValue,
          consumedMaterialCost: hideReportCosts ? 0 : weightCost,
          profitValue: hideReportCosts ? 0 : profitValue,
          profitMarginPct: hideReportCosts ? 0 : profitMarginPct,
          missingSelectedPriceBales: getMissingSelectedPriceBales(hideReportCosts, missingSelectedPriceBales),
          missingCostPriceBales: hideReportCosts ? 0 : missingCostPriceBales,
          missingSellingPriceBales: hideReportCosts ? 0 : missingSellingPriceBales,
        },
        kgComparison: {
          producedKg: totalBaleWeightKg,
          mixedKg: totalMixWeightKg,
          diffKg: kgDiff,
          diffLabel: getDiffLabel(kgDiff),
        },
        supplierMixBreakdown: safeSupplierMixBreakdown,
      });
    } catch (error: unknown) {
      logger.error("Error fetching production value report:", { error: error });
      sendHttpError(res, error);
    }
  });
}

function linkedBatchWeights(rows: readonly { id: number; totalWeightKg: MoneyInput }[]) {
  return rows.map((row) => ({ id: row.id, totalWeightKg: toMoney(row.totalWeightKg).toNumber() }));
}

function getFilteredBalanceOnTable(
  filteredTable: {
    weightKg: number;
    netChangeKg: number;
    direction: "unchanged" | "increase" | "decrease";
    costPerKg: number;
    value: number;
  },
  hideReportCosts: boolean
) {
  return {
    weightKg: filteredTable.weightKg,
    netChangeKg: filteredTable.netChangeKg,
    direction: filteredTable.direction,
    costPerKg: hideReportCosts ? 0 : filteredTable.costPerKg,
    value: hideReportCosts ? 0 : filteredTable.value,
  };
}

function getBalanceOnTable(
  balanceWeightKg: number,
  hideReportCosts: boolean,
  balanceCostPerKg: number,
  balanceValue: number
) {
  return {
    weightKg: balanceWeightKg,
    costPerKg: hideReportCosts ? 0 : balanceCostPerKg,
    value: hideReportCosts ? 0 : balanceValue,
  };
}

function getDiffLabel(kgDiff: number) {
  return kgDiff >= 0 ? "more produced than mixed" : "less produced than mixed";
}

function getFrom(from: string | undefined) {
  return from || null;
}

function getMissingSelectedPriceBales(hideReportCosts: boolean, missingSelectedPriceBales: number) {
  return hideReportCosts ? 0 : missingSelectedPriceBales;
}
