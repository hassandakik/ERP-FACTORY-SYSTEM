import { db } from "../../db";
import { intercompanyAccountLinks, companies, ledgerAccounts } from "@shared/schema";
import { eq, desc } from "drizzle-orm";

export async function loadIntercompanyLinks() {
  const links = await db
    .select({
      id: intercompanyAccountLinks.id,
      label: intercompanyAccountLinks.label,
      sourceCompanyId: intercompanyAccountLinks.sourceCompanyId,
      destCompanyId: intercompanyAccountLinks.destCompanyId,
      sourceLedgerAccountId: intercompanyAccountLinks.sourceLedgerAccountId,
      destLedgerAccountId: intercompanyAccountLinks.destLedgerAccountId,
      active: intercompanyAccountLinks.active,
      createdAt: intercompanyAccountLinks.createdAt,
      sourceCompanyName: companies.name,
      sourceLedgerName: ledgerAccounts.name,
    })
    .from(intercompanyAccountLinks)
    .leftJoin(companies, eq(companies.id, intercompanyAccountLinks.sourceCompanyId))
    .leftJoin(ledgerAccounts, eq(ledgerAccounts.id, intercompanyAccountLinks.sourceLedgerAccountId))
    .orderBy(desc(intercompanyAccountLinks.createdAt));

  // Enrich with dest company and dest ledger names
  const allCompanies = await db.select({ id: companies.id, name: companies.name }).from(companies);
  const allAccounts = await db
    .select({ id: ledgerAccounts.id, name: ledgerAccounts.name, companyId: ledgerAccounts.companyId })
    .from(ledgerAccounts);
  const companyMap = new Map(allCompanies.map((c) => [c.id, c.name]));
  const accountMap = new Map(allAccounts.map((a) => [a.id, a.name]));

  const enriched = links.map((l) => ({
    ...l,
    destCompanyName: companyMap.get(l.destCompanyId) ?? "Unknown",
    destLedgerName: accountMap.get(l.destLedgerAccountId) ?? "Unknown",
  }));
  return enriched;
}
