/**
 * Intercompany links of the group net position (accounting audit wave 13,
 * owner decision 1: paired elimination).
 *
 * The management group net position excludes identified intercompany balances;
 * paired reconciliation still records matched and unmatched amounts.
 * Accounts are recognised from what the
 * system itself records, never from a name or code pattern:
 *
 *   - inter_company_transfers: the from-company's from_ledger_account_id is
 *     its account with the to-company, and the reverse;
 *   - intercompany_pos_configs: source_interco_account_id (source company)
 *     with the destination company, dest_interco_account_id (destination)
 *     with the source company;
 *   - the parent-credit pair the PO import posts: a subsidiary's configured
 *     company_settings.parent_credit_account_id with its parent, and in the
 *     parent the receivable the PO import itself finds or creates for that
 *     subsidiary, the account named exactly "<subsidiary name> Credit"
 *     (routes/import/po-import.ts looks it up by that name in the parent);
 *   - every ledger account typed Intercompany (the classifier's party type),
 *     whose counterpart is unknown when no link above names it.
 *
 * Each read runs for one company at a time, inside that company's own scope
 * (the caller wraps it), so no cross-company query is needed.
 */
import { and, eq, isNull, or, lte, sql } from "drizzle-orm";
import { projectCreditPairs, type CreditHandoverMapping } from "../services/intercompany/projectCreditPairs";
import {
  interCompanyTransfers,
  intercompanyPosConfigs,
  intercompanyAccountLinks,
  ledgerAccounts,
  propertiesPurchasingEnrollments,
  propertiesSupplierAliases,
  propertiesCutoverReportingPairs,
  intercompanyAuditEvents,
} from "@shared/schema";

import { db } from "../db";
import { getPartyBalances } from "../services/accounting/balances/ledgerBalanceEngine";
import { storage } from "../storage";
import {
  collectExactPairs,
  createIntercompanyLinks,
  ledgerAccountRows,
  linkEnrollments,
  linkExplicitAccounts,
  linkParentAndTypedAccounts,
  linkPosConfigs,
  linkSupplierAliases,
  linkTransfers,
  supplierAccountRows,
  type CompanyLike,
  type IntercompanyAccount,
} from "./groupIntercompanyLinks";

export type { IntercompanyAccount, IntercompanyLinkSource } from "./groupIntercompanyLinks";

/**
 * The intercompany accounts of one company and their balances (run inside the company's scope).
 *
 * `includeExplicitLinks` adds intercompany_account_links relationships. Only the
 * unified consolidation report opts in: Group Net Position keeps its original
 * account set, so its eliminations and totals are unchanged.
 */
export async function loadCompanyIntercompanyAccounts(
  company: CompanyLike,
  allCompanies: readonly CompanyLike[],
  asOfDate: string,
  options: { includeExplicitLinks?: boolean } = {}
): Promise<IntercompanyAccount[]> {
  const companyId = company.id;
  const { links, link } = createIntercompanyLinks(companyId);

  const [transfers, posConfigs, explicitLinks, settings, accounts, enrollments, supplierAliases, reportingPairs] =
    await Promise.all([
      db
        .selectDistinct({
          fromCompanyId: interCompanyTransfers.fromCompanyId,
          toCompanyId: interCompanyTransfers.toCompanyId,
          fromLedgerAccountId: interCompanyTransfers.fromLedgerAccountId,
          toLedgerAccountId: interCompanyTransfers.toLedgerAccountId,
        })
        .from(interCompanyTransfers)
        .where(
          or(eq(interCompanyTransfers.fromCompanyId, companyId), eq(interCompanyTransfers.toCompanyId, companyId))
        ),
      db
        .select()
        .from(intercompanyPosConfigs)
        .where(
          or(eq(intercompanyPosConfigs.sourceCompanyId, companyId), eq(intercompanyPosConfigs.destCompanyId, companyId))
        ),
      options.includeExplicitLinks !== true
        ? Promise.resolve([] as (typeof intercompanyAccountLinks.$inferSelect)[])
        : db
            .select()
            .from(intercompanyAccountLinks)
            .where(
              and(
                eq(intercompanyAccountLinks.active, true),
                or(
                  eq(intercompanyAccountLinks.sourceCompanyId, companyId),
                  eq(intercompanyAccountLinks.destCompanyId, companyId)
                )
              )
            ),
      storage.getCompanySettings(companyId),
      db
        .select({ id: ledgerAccounts.id, name: ledgerAccounts.name, accountType: ledgerAccounts.accountType })
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt))),
      db
        .select()
        .from(propertiesPurchasingEnrollments)
        .where(
          or(
            eq(propertiesPurchasingEnrollments.erpCompanyId, companyId),
            eq(propertiesPurchasingEnrollments.propertiesCompanyId, companyId),
            eq(propertiesPurchasingEnrollments.formerParentCompanyId, companyId)
          )
        ),
      db
        .select({
          sourceCompanyId: propertiesSupplierAliases.sourceCompanyId,
          propertiesCompanyId: propertiesSupplierAliases.propertiesCompanyId,
          sourceClearingAccountId: propertiesSupplierAliases.sourceClearingAccountId,
          targetClearingAccountId: propertiesSupplierAliases.targetClearingAccountId,
        })
        .from(propertiesSupplierAliases)
        .where(
          and(
            lte(propertiesSupplierAliases.effectiveDate, asOfDate),
            or(
              eq(propertiesSupplierAliases.sourceCompanyId, companyId),
              eq(propertiesSupplierAliases.propertiesCompanyId, companyId)
            )
          )
        ),
      db
        .select()
        .from(propertiesCutoverReportingPairs)
        .where(
          and(
            or(
              eq(propertiesCutoverReportingPairs.leftCompanyId, companyId),
              eq(propertiesCutoverReportingPairs.rightCompanyId, companyId)
            ),
            or(
              lte(propertiesCutoverReportingPairs.effectiveDate, asOfDate),
              eq(propertiesCutoverReportingPairs.pairKind, "legacy-credit")
            )
          )
        ),
    ]);

  linkTransfers(companyId, transfers, link);
  linkPosConfigs(companyId, posConfigs, link);
  linkExplicitAccounts(companyId, explicitLinks, link);
  linkSupplierAliases(companyId, supplierAliases, link);
  linkEnrollments(companyId, asOfDate, enrollments, link);
  const parentCreditAccountId = settings?.parentCreditAccountId;
  linkParentAndTypedAccounts({ company, allCompanies, parentCreditAccountId, accounts, enrollments }, link);
  const accountById = new Map(accounts.map((account) => [account.id, account]));

  const handovers = enrollments.length
    ? await db
        .select({ payload: intercompanyAuditEvents.payload })
        .from(intercompanyAuditEvents)
        .where(
          and(
            eq(intercompanyAuditEvents.eventType, "properties-parent-credit-handover-committed"),
            sql`${intercompanyAuditEvents.payload}->>\'effectiveDate\'<=${asOfDate}`
          )
        )
    : [];
  const mappings = handovers.flatMap((h) => (h.payload as { rows: CreditHandoverMapping[] }).rows);
  const projected = projectCreditPairs(reportingPairs, mappings, asOfDate);
  const { exactLedgers, exactSuppliers } = collectExactPairs(companyId, projected, link);
  // Only this company's own accounts (a configured id in another company is not its account).
  if ([...exactLedgers.keys()].some((id) => !accountById.has(id)))
    throw new Error("Enrolled reporting ledger unavailable");
  const ids = [...links.keys()].filter((id) => accountById.has(id));
  const [ledgerBalances, supplierBalances] = await Promise.all([
    ids.length
      ? getPartyBalances(db, { companyId, kind: "ledger", ids, asOf: asOfDate })
      : Promise.resolve({ parties: [] }),
    exactSuppliers.size
      ? getPartyBalances(db, { companyId, kind: "supplier", ids: [...exactSuppliers.keys()], asOf: asOfDate })
      : Promise.resolve({ parties: [] }),
  ]);
  const balanceById = new Map(ledgerBalances.parties.map((p) => [p.id, p.historicalBaseClosing]));
  const result = ledgerAccountRows(companyId, ids, { links, exactLedgers, accountById, balanceById });
  result.push(...supplierAccountRows(companyId, exactSuppliers, supplierBalances.parties));
  return result;
}
