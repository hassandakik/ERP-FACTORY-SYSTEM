// Extracted from ./supplier-usage.ts
import { savedCompanyTimeZone } from "../../services/accounting/companyBusinessDate";
import { loadCompanyDocumentIdentity } from "../../services/companyDocumentIdentity";
import type { Request, Response } from "express";
import type { AppDb } from "../shared/routeBoundaryTypes";
import { sqlArray } from "../../lib/sqlArray";
import { eq, and, sql } from "drizzle-orm";
import { factoryContainers, factoryRawStock, factoryMixBatchSources, companies } from "@shared/schema";
import { getUserHideAllCosts } from "../factory/helpers/_helpersHelpers";
import { generateEmptyExcel, generateEmptyPdf } from "./_helpers";

export async function validateSupplierUsageReportRequest(req: Request, res: Response, db: AppDb) {
  const hideAllCosts = await getUserHideAllCosts(req);
  const { companyId, supplierId, startDate, endDate, format } = req.body;

  if (!companyId || !startDate || !endDate) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "companyId, startDate, and endDate are required" }),
    };
  }
  if (format !== "pdf" && format !== "excel") {
    return { done: true as const, value: res.status(400).json({ message: "format must be 'pdf' or 'excel'" }) };
  }

  const [company] = await db.select().from(companies).where(eq(companies.id, companyId));
  if (!company) {
    return { done: true as const, value: res.status(404).json({ message: "Company not found" }) };
  }

  const containerConditions = [eq(factoryContainers.companyId, companyId)];
  if (supplierId) {
    containerConditions.push(eq(factoryContainers.supplierId, supplierId));
  }

  const allContainers = await db
    .select()
    .from(factoryContainers)
    .where(and(...containerConditions));

  const containerIds = allContainers.map((c) => c.id);

  if (containerIds.length === 0) {
    return { done: true as const, value: sendEmptyReport(res, format, company, startDate, endDate) };
  }

  const allRawStock = await db
    .select({
      id: factoryRawStock.id,
      companyId: factoryRawStock.companyId,
      containerId: factoryRawStock.containerId,
      receivedKg: factoryRawStock.receivedKg,
      usedKg: factoryRawStock.usedKg,
      costPerKg: factoryRawStock.costPerKg,
      costPerKgUsd: factoryRawStock.costPerKgUsd,
      offloadedAt: factoryRawStock.offloadedAt,
      createdAt: factoryRawStock.createdAt,
    })
    .from(factoryRawStock)
    .where(eq(factoryRawStock.companyId, companyId));

  const relevantRawStock = allRawStock.filter((rs) => containerIds.includes(rs.containerId));

  const allMixSources = await db
    .select({
      id: factoryMixBatchSources.id,
      mixBatchId: factoryMixBatchSources.mixBatchId,
      containerId: factoryMixBatchSources.containerId,
      weightKg: factoryMixBatchSources.weightKg,
      costPerKg: factoryMixBatchSources.costPerKg,
      totalCost: factoryMixBatchSources.totalCost,
      createdAt: factoryMixBatchSources.createdAt,
    })
    .from(factoryMixBatchSources)
    .where(sql`${factoryMixBatchSources.containerId} = ANY(${sqlArray(containerIds)})`);
  return {
    done: false as const,
    timezone: await savedCompanyTimeZone(companyId),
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
  };
}

async function sendEmptyReport(
  res: Response,
  format: "pdf" | "excel",
  company: { id: number; name: string },
  startDate: string,
  endDate: string
) {
  if (format === "pdf") return generateEmptyPdf(res, company.id, startDate, endDate);
  return generateEmptyExcel(res, await loadCompanyDocumentIdentity(company.id), startDate, endDate);
}
