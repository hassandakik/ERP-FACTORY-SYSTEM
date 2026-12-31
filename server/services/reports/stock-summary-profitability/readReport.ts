import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import type { CompanyOutcome, ReportCompany } from "./buildReport";
import { readErpCompany, type CompanyPeriod } from "./readErpCompany";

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
  };
}

async function readCompanyOutcome(tx: DbTransaction, period: CompanyPeriod): Promise<CompanyOutcome> {
  const company = await readCompany(tx, period.companyId);
  switch (company.companyType) {
    case "erp":
    case "supplier_partner":
      return { company, data: await readErpCompany(tx, period) };
    default:
      return { company, data: null, source: "factory", unavailableReason: "not-supported" };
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
      return outcomes;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
