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
import { toMoney } from "../lib/money";
import { canonicalAccountType } from "../services/accounting/account/accountClassification";
import { getPartyBalances } from "../services/accounting/balances/ledgerBalanceEngine";
import { storage } from "../storage";
import { defined } from "@shared/defined";

export type IntercompanyLinkSource = "transfer" | "posConfig" | "explicitLink" | "parentCredit" | "intercompanyType";

export interface IntercompanyAccount {
  companyId: number;
  accountId: number;
  /** Legacy rows omit the kind; a supplier ID is never a ledger ID. */
  accountKind?: "ledger" | "supplier";
  exactPairKey?: string;
  exactPairKind?: string;
  accountName: string;
  /** The other company of each link naming the account (empty: no counterpart recorded). */
  counterpartyCompanyIds: number[];
  sources: IntercompanyLinkSource[];
  /** Ledger balance as of the date, historical USD base, debit positive (receivable positive). */
  balance: string;
}

interface CompanyLike {
  id: number;
  name: string;
  parentCompanyId?: number | null;
}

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
  const links = new Map<number, { counterparties: Set<number>; sources: Set<IntercompanyLinkSource> }>();
  const link = (accountId: number | null | undefined, counterparty: number | null, source: IntercompanyLinkSource) => {
    if (!accountId || !Number.isInteger(accountId)) return;
    const entry = links.get(accountId) ?? { counterparties: new Set<number>(), sources: new Set() };
    if (counterparty !== null && counterparty !== companyId) entry.counterparties.add(counterparty);
    entry.sources.add(source);
    links.set(accountId, entry);
  };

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

  for (const transfer of transfers) {
    if (transfer.fromCompanyId === companyId) link(transfer.fromLedgerAccountId, transfer.toCompanyId, "transfer");
    if (transfer.toCompanyId === companyId) link(transfer.toLedgerAccountId, transfer.fromCompanyId, "transfer");
  }
  for (const config of posConfigs) {
    if (config.sourceCompanyId === companyId) link(config.sourceIntercoAccountId, config.destCompanyId, "posConfig");
    if (config.destCompanyId === companyId) link(config.destIntercoAccountId, config.sourceCompanyId, "posConfig");
  }
  // Explicit two-company account relationships are recorded independently
  // from transfer journals and POS configuration; they must be reconciled
  // without guessing counterparties from account names.
  for (const item of explicitLinks) {
    if (item.sourceCompanyId === companyId) link(item.sourceLedgerAccountId, item.destCompanyId, "explicitLink");
    if (item.destCompanyId === companyId) link(item.destLedgerAccountId, item.sourceCompanyId, "explicitLink");
  }
  // A verified migration clearing account participates once, irrespective of
  // how many source suppliers share the paired account. This is not a cash settlement.
  for (const alias of supplierAliases) {
    if (alias.sourceCompanyId === companyId)
      link(alias.sourceClearingAccountId, alias.propertiesCompanyId, "explicitLink");
    if (alias.propertiesCompanyId === companyId)
      link(alias.targetClearingAccountId, alias.sourceCompanyId, "explicitLink");
  }
  // Preserve both reviewed former and new parent pairs, without inferring an account from its name.
  for (const e of enrollments) {
    if (e.erpCompanyId === companyId) {
      link(e.formerChildCreditAccountId, e.formerParentCompanyId, "explicitLink");
      if (e.effectiveDate <= asOfDate) link(e.newChildCreditAccountId, e.propertiesCompanyId, "explicitLink");
    }
    if (e.formerParentCompanyId === companyId) link(e.formerParentReceivableAccountId, e.erpCompanyId, "explicitLink");
    if (e.propertiesCompanyId === companyId && e.effectiveDate <= asOfDate)
      link(e.newParentReceivableAccountId, e.erpCompanyId, "explicitLink");
  }
  if (company.parentCompanyId && !enrollments.some((e) => e.erpCompanyId === companyId)) {
    link(Number(settings?.parentCreditAccountId) || null, company.parentCompanyId, "parentCredit");
  }
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const accountIdByName = new Map(accounts.map((account) => [account.name, account.id]));
  for (const child of allCompanies) {
    if (Number(child.parentCompanyId) !== companyId || enrollments.some((e) => e.erpCompanyId === child.id)) continue;
    link(accountIdByName.get(`${child.name} Credit`), child.id, "parentCredit");
  }
  for (const account of accounts) {
    if (canonicalAccountType(account.accountType) === "Intercompany") link(account.id, null, "intercompanyType");
  }

  // Enrolled pairs are immutable exact counterpart identities. Do not
  // combine their balances merely because two rows share a company pair.
  const exactLedgers = new Map<number, { counterparty: number; key: string; kind: string }>();
  const exactSuppliers = new Map<number, { counterparty: number; key: string; kind: string }>();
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
  for (const pair of projectCreditPairs(reportingPairs, mappings, asOfDate)) {
    const left = pair.leftCompanyId === companyId;
    const counterparty = left ? pair.rightCompanyId : pair.leftCompanyId;
    const key = "properties-cutover:" + pair.id;
    const supplierId = left ? null : pair.rightSupplierId;
    const ledgerId = left ? pair.leftLedgerAccountId : pair.rightLedgerAccountId;
    const id = supplierId ?? ledgerId;
    if (!id || counterparty === companyId) throw new Error("Invalid enrolled reporting pair");
    const map = supplierId === null ? exactLedgers : exactSuppliers;
    if (map.has(id)) throw new Error("Repeated enrolled reporting account");
    map.set(id, { counterparty, key, kind: pair.pairKind });
    if (supplierId === null) link(id, counterparty, "explicitLink");
  }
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
  const result: IntercompanyAccount[] = ids.map((accountId) => {
    const entry = defined(links.get(accountId), "intercompany link entry"),
      exact = exactLedgers.get(accountId);
    if (exact && !balanceById.has(accountId)) throw new Error("Enrolled ledger balance missing");
    return {
      companyId,
      accountId,
      accountName: accountById.get(accountId)?.name ?? "Account #" + accountId,
      counterpartyCompanyIds: exact ? [exact.counterparty] : [...entry.counterparties].sort((a, b) => a - b),
      sources: [...entry.sources],
      balance: toMoney(balanceById.get(accountId) ?? 0).toFixed(2),
      ...(exact ? { accountKind: "ledger" as const, exactPairKey: exact.key, exactPairKind: exact.kind } : {}),
    };
  });
  for (const [id, exact] of exactSuppliers) {
    const party = supplierBalances.parties.find((p) => p.id === id);
    if (!party) throw new Error("Enrolled partner supplier balance missing");
    result.push({
      companyId,
      accountId: id,
      accountKind: "supplier",
      accountName: party.name,
      counterpartyCompanyIds: [exact.counterparty],
      sources: ["explicitLink"],
      balance: toMoney(party.historicalBaseClosing).toFixed(2),
      exactPairKey: exact.key,
      exactPairKind: exact.kind,
    });
  }
  return result;
}
