/**
 * Pure account-linking rules of loadCompanyIntercompanyAccounts
 * (./groupIntercompany.ts): which of a company's accounts are intercompany
 * accounts, which company each points at, and the rows reported for them.
 * Nothing here reads the database.
 */
import type {
  interCompanyTransfers,
  intercompanyPosConfigs,
  intercompanyAccountLinks,
  ledgerAccounts,
  propertiesPurchasingEnrollments,
  propertiesSupplierAliases,
  propertiesCutoverReportingPairs,
} from "@shared/schema";
import { defined } from "@shared/defined";
import { toMoney } from "../lib/money";
import { canonicalAccountType } from "../services/accounting/account/accountClassification";
import type { PartyBalance } from "../services/accounting/balances/ledgerBalanceEngine";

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

export interface CompanyLike {
  id: number;
  name: string;
  parentCompanyId?: number | null;
}

type LinkEntry = { counterparties: Set<number>; sources: Set<IntercompanyLinkSource> };
type LinkAccount = (
  accountId: number | null | undefined,
  counterparty: number | null,
  source: IntercompanyLinkSource
) => void;
type ExactPair = { counterparty: number; key: string; kind: string };
type TransferRow = Pick<
  typeof interCompanyTransfers.$inferSelect,
  "fromCompanyId" | "toCompanyId" | "fromLedgerAccountId" | "toLedgerAccountId"
>;
type SupplierAliasRow = Pick<
  typeof propertiesSupplierAliases.$inferSelect,
  "sourceCompanyId" | "propertiesCompanyId" | "sourceClearingAccountId" | "targetClearingAccountId"
>;
type EnrollmentRow = typeof propertiesPurchasingEnrollments.$inferSelect;
type AccountRow = Pick<typeof ledgerAccounts.$inferSelect, "id" | "name" | "accountType">;
type ReportingPairRow = typeof propertiesCutoverReportingPairs.$inferSelect;

/** Collects each linked account with its counterpart companies and link sources. */
export function createIntercompanyLinks(companyId: number) {
  const links = new Map<number, LinkEntry>();
  const link: LinkAccount = (accountId, counterparty, source) => {
    if (!accountId || !Number.isInteger(accountId)) return;
    const entry = links.get(accountId) ?? { counterparties: new Set<number>(), sources: new Set() };
    if (counterparty !== null && counterparty !== companyId) entry.counterparties.add(counterparty);
    entry.sources.add(source);
    links.set(accountId, entry);
  };
  return { links, link };
}

export function linkTransfers(companyId: number, transfers: readonly TransferRow[], link: LinkAccount) {
  for (const transfer of transfers) {
    if (transfer.fromCompanyId === companyId) link(transfer.fromLedgerAccountId, transfer.toCompanyId, "transfer");
    if (transfer.toCompanyId === companyId) link(transfer.toLedgerAccountId, transfer.fromCompanyId, "transfer");
  }
}

export function linkPosConfigs(
  companyId: number,
  posConfigs: readonly (typeof intercompanyPosConfigs.$inferSelect)[],
  link: LinkAccount
) {
  for (const config of posConfigs) {
    if (config.sourceCompanyId === companyId) link(config.sourceIntercoAccountId, config.destCompanyId, "posConfig");
    if (config.destCompanyId === companyId) link(config.destIntercoAccountId, config.sourceCompanyId, "posConfig");
  }
}

/**
 * Explicit two-company account relationships are recorded independently
 * from transfer journals and POS configuration; they must be reconciled
 * without guessing counterparties from account names.
 */
export function linkExplicitAccounts(
  companyId: number,
  explicitLinks: readonly (typeof intercompanyAccountLinks.$inferSelect)[],
  link: LinkAccount
) {
  for (const item of explicitLinks) {
    if (item.sourceCompanyId === companyId) link(item.sourceLedgerAccountId, item.destCompanyId, "explicitLink");
    if (item.destCompanyId === companyId) link(item.destLedgerAccountId, item.sourceCompanyId, "explicitLink");
  }
}

/**
 * A verified migration clearing account participates once, irrespective of
 * how many source suppliers share the paired account. This is not a cash settlement.
 */
export function linkSupplierAliases(
  companyId: number,
  supplierAliases: readonly SupplierAliasRow[],
  link: LinkAccount
) {
  for (const alias of supplierAliases) {
    if (alias.sourceCompanyId === companyId)
      link(alias.sourceClearingAccountId, alias.propertiesCompanyId, "explicitLink");
    if (alias.propertiesCompanyId === companyId)
      link(alias.targetClearingAccountId, alias.sourceCompanyId, "explicitLink");
  }
}

/** Preserve both reviewed former and new parent pairs, without inferring an account from its name. */
export function linkEnrollments(
  companyId: number,
  asOfDate: string,
  enrollments: readonly EnrollmentRow[],
  link: LinkAccount
) {
  for (const e of enrollments) {
    if (e.erpCompanyId === companyId) {
      link(e.formerChildCreditAccountId, e.formerParentCompanyId, "explicitLink");
      if (e.effectiveDate <= asOfDate) link(e.newChildCreditAccountId, e.propertiesCompanyId, "explicitLink");
    }
    if (e.formerParentCompanyId === companyId) link(e.formerParentReceivableAccountId, e.erpCompanyId, "explicitLink");
    if (e.propertiesCompanyId === companyId && e.effectiveDate <= asOfDate)
      link(e.newParentReceivableAccountId, e.erpCompanyId, "explicitLink");
  }
}

/** Parent-credit accounts of the company and of its children, then accounts typed Intercompany. */
export function linkParentAndTypedAccounts(
  source: {
    company: CompanyLike;
    allCompanies: readonly CompanyLike[];
    parentCreditAccountId: number | null | undefined;
    accounts: readonly AccountRow[];
    enrollments: readonly EnrollmentRow[];
  },
  link: LinkAccount
) {
  const { company, allCompanies, parentCreditAccountId, accounts, enrollments } = source;
  const companyId = company.id;
  if (company.parentCompanyId && !enrollments.some((e) => e.erpCompanyId === companyId)) {
    link(Number(parentCreditAccountId) || null, company.parentCompanyId, "parentCredit");
  }
  const accountIdByName = new Map(accounts.map((account) => [account.name, account.id]));
  for (const child of allCompanies) {
    if (Number(child.parentCompanyId) !== companyId || enrollments.some((e) => e.erpCompanyId === child.id)) continue;
    link(accountIdByName.get(`${child.name} Credit`), child.id, "parentCredit");
  }
  for (const account of accounts) {
    if (canonicalAccountType(account.accountType) === "Intercompany") link(account.id, null, "intercompanyType");
  }
}

function exactPairIdentity(pair: ReportingPairRow, companyId: number) {
  const left = pair.leftCompanyId === companyId;
  const counterparty = left ? pair.rightCompanyId : pair.leftCompanyId;
  const key = "properties-cutover:" + pair.id;
  const supplierId = left ? null : pair.rightSupplierId;
  const ledgerId = left ? pair.leftLedgerAccountId : pair.rightLedgerAccountId;
  const id = supplierId ?? ledgerId;
  return { counterparty, key, supplierId, id };
}

/**
 * Enrolled pairs are immutable exact counterpart identities. Do not
 * combine their balances merely because two rows share a company pair.
 */
export function collectExactPairs(companyId: number, pairs: readonly ReportingPairRow[], link: LinkAccount) {
  const exactLedgers = new Map<number, ExactPair>();
  const exactSuppliers = new Map<number, ExactPair>();
  for (const pair of pairs) {
    const { counterparty, key, supplierId, id } = exactPairIdentity(pair, companyId);
    if (!id || counterparty === companyId) throw new Error("Invalid enrolled reporting pair");
    const map = supplierId === null ? exactLedgers : exactSuppliers;
    if (map.has(id)) throw new Error("Repeated enrolled reporting account");
    map.set(id, { counterparty, key, kind: pair.pairKind });
    if (supplierId === null) link(id, counterparty, "explicitLink");
  }
  return { exactLedgers, exactSuppliers };
}

export function ledgerAccountRows(
  companyId: number,
  ids: readonly number[],
  source: {
    links: Map<number, LinkEntry>;
    exactLedgers: Map<number, ExactPair>;
    accountById: Map<number, AccountRow>;
    balanceById: Map<number | null, PartyBalance["historicalBaseClosing"]>;
  }
): IntercompanyAccount[] {
  const { links, exactLedgers, accountById, balanceById } = source;
  return ids.map((accountId) => {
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
}

export function supplierAccountRows(
  companyId: number,
  exactSuppliers: Map<number, ExactPair>,
  parties: readonly PartyBalance[]
): IntercompanyAccount[] {
  const rows: IntercompanyAccount[] = [];
  for (const [id, exact] of exactSuppliers) {
    const party = parties.find((p) => p.id === id);
    if (!party) throw new Error("Enrolled partner supplier balance missing");
    rows.push({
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
  return rows;
}
