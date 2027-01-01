import { loadCompanyDocumentIdentity } from "../../services/companyDocumentIdentity";
import { groupMaterials, receivedStock, consumedStock, producedBales, baleDate } from "./supplierUsagePeriod";
/**
 * factoryReportRoutes: FactorySupplierUsageReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import type { AppDb, AuthMiddleware } from "../shared/routeBoundaryTypes";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getClientDate } from "../../lib/dateUtils";
import { MoneyDecimal, sumMoney, toMoney } from "../../lib/money";
import { eq, desc } from "drizzle-orm";
import { factorySuppliers, factoryMixBatches, factoryBales } from "@shared/schema";
import { generateExcel, generatePdf, writeDaybookEntry } from "./_helpers";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { validateSupplierUsageReportRequest } from "./validateSupplierUsageReportRequest";

// The handler keeps its own required-field and format checks.
const supplierUsageReportInput = {
  query: emptyQuery,
  body: z.strictObject({
    companyId: z.union([z.number(), z.string()]).nullable().optional(),
    supplierId: z.union([z.number(), z.string()]).nullable().optional(),
    startDate: z.string().nullable().optional(),
    endDate: z.string().nullable().optional(),
    format: z.string().optional(),
  }),
} satisfies RequestSchemas;

export function registerFactorySupplierUsageReportRoutes(app: Express, requireAuth: AuthMiddleware, db: AppDb) {
  app.post(
    "/api/factory/reports/supplier-usage",
    requireAuth,
    validateRequest(supplierUsageReportInput),
    async (req: Request, res: Response) => {
      try {
        const supplierUsageReportRequestResult = await validateSupplierUsageReportRequest(req, res, db);
        if (supplierUsageReportRequestResult.done) return supplierUsageReportRequestResult.value;
        const {
          hideAllCosts,
          companyId,
          supplierId,
          startDate,
          endDate,
          format,
          company,
          allContainers,
          relevantRawStock,
          allMixSources,
        } = supplierUsageReportRequestResult;

        const allMixBatches = await db
          .select()
          .from(factoryMixBatches)
          .where(eq(factoryMixBatches.companyId, companyId));

        const mixBatchMap = new Map();
        for (const mb of allMixBatches) {
          mixBatchMap.set(mb.id, mb);
        }

        const allBales = await db
          .select()
          .from(factoryBales)
          .where(eq(factoryBales.companyId, companyId))
          .orderBy(desc(factoryBales.createdAt));

        const suppliers = await db.select().from(factorySuppliers).where(eq(factorySuppliers.companyId, companyId));

        const supplierMap = new Map();
        for (const s of suppliers) {
          supplierMap.set(s.id, s);
        }

        const containerMap = new Map();
        for (const c of allContainers) {
          containerMap.set(c.id, c);
        }

        const { mixBatchIdsByContainer, supplierGroups } = groupMaterials(supplierUsageReportRequestResult);
        const supplierSummaries = [];

        for (const [sid, sContainers] of Array.from(supplierGroups.entries())) {
          const supplier = supplierMap.get(sid);
          const resolveSupplierName = () => (supplier ? supplier.name : `Unknown (ID: ${sid})`);
          const supplierName = resolveSupplierName();
          const sContainerIds = sContainers.map((c) => c.id);
          const sRawStock = relevantRawStock.filter((rs) => sContainerIds.includes(rs.containerId));

          const { openingReceived, openingUsed, periodPurchased, costsPerKg } = receivedStock(
            sRawStock,
            supplierUsageReportRequestResult
          );
          const periodUsed = consumedStock(supplierUsageReportRequestResult, sContainerIds, mixBatchMap);
          const periodBales = producedBales(
            supplierUsageReportRequestResult,
            sContainerIds,
            mixBatchIdsByContainer,
            allBales
          );

          const totalBales = periodBales.length;
          const periodPurchasedKg = sumMoney(periodPurchased);
          const periodUsedKg = sumMoney(periodUsed);
          const openingBalance = sumMoney(openingReceived).minus(sumMoney(openingUsed));
          const remaining = openingBalance.plus(periodPurchasedKg).minus(periodUsedKg);
          const avgCostPerKg =
            costsPerKg.length > 0 ? sumMoney(costsPerKg).div(costsPerKg.length) : new MoneyDecimal(0);
          const totalCost = periodPurchasedKg.times(avgCostPerKg);
          const costPerBale = totalBales > 0 ? totalCost.div(totalBales) : new MoneyDecimal(0);

          supplierSummaries.push({
            supplierId: sid,
            supplierName,
            openingBalance: openingBalance.toNumber(),
            totalPurchasedKg: periodPurchasedKg.toNumber(),
            totalUsedKg: periodUsedKg.toNumber(),
            remaining: remaining.toNumber(),
            avgCostPerKg: avgCostPerKg.toNumber(),
            costPerBale: costPerBale.toNumber(),
            totalBales,
            totalCost: totalCost.toNumber(),
            bales: periodBales,
          });
        }

        const baleBreakdown = [];
        for (const summary of supplierSummaries) {
          for (const bale of summary.bales) {
            const mixSources = allMixSources.filter((ms) => ms.mixBatchId === bale.mixBatchId);
            const materials = mixSources.map((ms) => {
              const container = containerMap.get(ms.containerId);
              return {
                containerId: ms.containerId,
                containerNumber: container ? container.containerNumber : `C-${ms.containerId}`,
                weightKg: toMoney(ms.weightKg).toNumber(),
                costPerKg: toMoney(ms.costPerKg).toNumber(),
                totalCost: toMoney(ms.totalCost).toNumber(),
              };
            });

            baleBreakdown.push({
              baleId: bale.id,
              baleCode: bale.baleCode,
              referenceNumber: bale.referenceNumber,
              productName: bale.productName || bale.baleCode,
              supplierName: summary.supplierName,
              weightKg: toMoney(bale.weightKg).toNumber(),
              costPerKg: toMoney(bale.costPerKg).toNumber(),
              totalCost: toMoney(bale.totalCost).toNumber(),
              date: baleDate(bale, supplierUsageReportRequestResult.timezone),
              materials,
            });
          }
        }

        if (format === "pdf") {
          await generatePdf(res, company, startDate, endDate, supplierSummaries, baleBreakdown, hideAllCosts);
        } else {
          await generateExcel(
            res,
            await loadCompanyDocumentIdentity(companyId),
            startDate,
            endDate,
            supplierSummaries,
            baleBreakdown,
            allMixSources,
            containerMap,
            supplierMap,
            hideAllCosts
          );
        }
        const today = getClientDate(req);
        const buildWriteDaybookEntryInput = () => ({
          companyId,
          txDate: today,
          txType: "REPORT_GENERATED",
          description: `Supplier Usage Report (${format.toUpperCase()}) – ${startDate} to ${endDate}${supplierId ? ` – ${supplierMap.get(supplierId)?.name || `Supplier #${supplierId}`}` : " – All Suppliers"}`,
          metaJson: JSON.stringify({ format, startDate, endDate, supplierId: supplierId || null }),
        });
        await writeDaybookEntry(db, buildWriteDaybookEntryInput());
      } catch (error: unknown) {
        logger.error("Error generating supplier usage report:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
