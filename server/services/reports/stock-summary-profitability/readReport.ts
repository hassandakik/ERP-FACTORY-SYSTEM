import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import type { StockReportSource, StockReportUnavailableReason } from "@shared/stockSummaryProfitability";
import { db, type DbTransaction } from "../../../db";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import type { CompanyOutcome, ReportCompany } from "./buildReport";
import { readFactoryCompany } from "./readFactoryCompany";
import { readGroupSales } from "./readTradeBetweenCompanies";
import { readRetailCompany } from "./readRetailCompany";
import { readTradingCompany } from "./readTradingCompany";
import { readErpCompany, type CompanyPeriod } from "./readErpCompany";

const SOURCES: Record<string, StockReportSource> = {
  ...{ erp: "erp", supplier_partner: "erp", factory: "factory", factory_v2: "factory", retail: "retail" },
};

async function readCompany(tx: DbTransaction, companyId: number): Promise<ReportCompany> {
  await assertTransactionCompanyScope(tx, companyId);
  const [company] = await tx
    .select({ name: companies.name, companyType: companies.companyType, currency: companies.baseCurrency })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company) throw new Error("STOCK_REPORT_COMPANY_NOT_FOUND");
  return {
    companyId,
    name: company.name,
    companyType: company.companyType ?? "erp",
    currency: company.currency ?? "USD",
    today: await companyBusinessDate(companyId, tx),
  };
}

function whyNotReadable(company: ReportCompany, period: CompanyPeriod): StockReportUnavailableReason | null {
  const located = !["factory", "factory_v2", "properties"].includes(company.companyType);
  if (located && !period.locationIds.length) return "no-location";
  return period.startDate > company.today ? "not-started" : null;
}

async function readFactoryOutcome(
  tx: DbTransaction,
  period: CompanyPeriod,
  company: ReportCompany
): Promise<CompanyOutcome> {
  const data = await readFactoryCompany(tx, period, company.name);
  if ("opening" in data) return { company, data };
  return { company, data: null, source: "factory", unavailableReason: "history-not-recorded", ...data };
}

/** Companies can stand in time zones where the last chosen day has not come yet, so each stops at its own today. */
async function readCompanyOutcome(tx: DbTransaction, asked: CompanyPeriod): Promise<CompanyOutcome> {
  const company = await readCompany(tx, asked.companyId);
  const { today } = company;
  const period = asked.endDate > today ? { ...asked, endDate: today } : asked;
  const unavailableReason = whyNotReadable(company, period);
  if (unavailableReason) {
    const source = SOURCES[company.companyType] ?? "trading";
    return { company, data: null, source, unavailableReason, availableFrom: null };
  }
  switch (company.companyType) {
    case "erp":
    case "supplier_partner":
      return { company, data: await readErpCompany(tx, period) };
    case "factory":
    case "factory_v2":
      return readFactoryOutcome(tx, period, company);
    case "retail":
      return { company, data: await readRetailCompany(tx, period) };
    default:
      return { company, data: await readTradingCompany(tx, period) };
  }
}

async function addGroupSales(tx: DbTransaction, outcomes: readonly CompanyOutcome[]) {
  const companyIds = outcomes.map((outcome) => outcome.company.companyId);
  for (const { company, data } of outcomes) {
    if (!data) continue;
    const orderIds = data.lines.flatMap((line) =>
      line.sales && line.document?.kind === "factory-order" ? [line.document.id] : []
    );
    data.groupSales = await readGroupSales(tx, company.companyId, [...new Set(orderIds)], companyIds);
  }
}

/**
 * Every company is read in the same repeatable-read, read-only transaction, so
 * a sale saved meanwhile is either in all of the figures or in none of them.
 */
export function readCompanyOutcomes(periods: readonly CompanyPeriod[]): Promise<CompanyOutcome[]> {
  return db.transaction(
    async (tx) => {
      const outcomes: CompanyOutcome[] = [];
      for (const period of periods) outcomes.push(await readCompanyOutcome(tx, period));
      await addGroupSales(tx, outcomes);
      return outcomes;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
