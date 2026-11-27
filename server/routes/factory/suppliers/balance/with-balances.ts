/**
 * supplierBalanceRoutes: SupplierWithBalances endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { requireAuth } from "../../../../auth";
import { loadSuppliersWithBalancesData } from "./loadSuppliersWithBalancesData";
import { createSupplierStatsCalculator } from "./createSupplierStatsCalculator";
import { computeSupplierAndBrokerStats } from "./computeSupplierAndBrokerStats";
import { buildSuppliersWithBalances } from "./with-balances-helpers";

export function registerSupplierWithBalancesRoutes(app: Express) {
  app.get("/api/factory/suppliers/with-balances", requireAuth, async (req: Request, res: Response) => {
    try {
      const suppliersWithBalancesData = await loadSuppliersWithBalancesData(req, res);
      if (suppliersWithBalancesData.done) return suppliersWithBalancesData.value;
      const {
        allFxTransfers,
        allOffloadAdditionalCharges,
        allPayments,
        companyId,
        configuredFxRates,
        containers,
        includeOtw,
        ledgerExposure,
        ledgerFields,
        settlementBalances,
        suppliersList,
        voucherFxUnresolvedSuppliers,
        voucherPaidBySupplierCurrency,
        voucherPaidBySupplierCurrencyUsd,
      } = suppliersWithBalancesData;
      const { computeStats } = createSupplierStatsCalculator({
        allFxTransfers,
        allOffloadAdditionalCharges,
        allPayments,
        configuredFxRates,
        containers,
        voucherFxUnresolvedSuppliers,
        voucherPaidBySupplierCurrency,
        voucherPaidBySupplierCurrencyUsd,
      });
      const { brokerParentIds, brokerStmtMap, statsById } = await computeSupplierAndBrokerStats({
        companyId,
        computeStats,
        includeOtw,
        suppliersList,
      });
      const { suppliersWithBalances } = buildSuppliersWithBalances({
        brokerParentIds,
        brokerStmtMap,
        configuredFxRates,
        ledgerExposure,
        ledgerFields,
        settlementBalances,
        statsById,
        suppliersList,
      });
      sendSuppliersWithBalances({ suppliersWithBalances }, res);
    } catch (error: unknown) {
      logger.error("Error fetching factory suppliers with balances:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function sendSuppliersWithBalances(
  { suppliersWithBalances }: Pick<Awaited<ReturnType<typeof buildSuppliersWithBalances>>, "suppliersWithBalances">,
  res: Response
) {
  res.json(suppliersWithBalances.sort((a, b) => a.name.localeCompare(b.name)));
  return {};
}
