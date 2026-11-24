import {
  accountIdentityKey,
  type ReportAccountIdentity,
  type ReportSourceResult,
} from "@shared/reportBuilder/dataSources";
import { FINANCIAL_METRICS, type FinancialSectionResult } from "@shared/reportBuilder/financialAnalysis";
import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { combineAmounts, formatAmounts, type Amounts } from "./financialAmounts";

export interface ConsolidationAccount {
  member: ReportAccountIdentity;
  amounts: Amounts;
}
const fail = (message: string): never => {
  throw new WorksheetLayoutError("FINANCIAL_DATA", message);
};

/**
 * Explicit full-account elimination, not transaction-level matching.
 * Both selected reciprocal ledgers must be wholly reconciled at opening,
 * closing and period movement. No partial or inferred elimination.
 */
export function eliminateMatchedAccounts(
  accounts: readonly ConsolidationAccount[],
  binding: TemplateBinding,
  data: ReportSourceResult
): { retained: ConsolidationAccount[]; evidence: NonNullable<FinancialSectionResult["elimination"]> } {
  if (
    binding.source !== "intercompany-links" ||
    data.source !== "intercompany-links" ||
    data.basis !== "current-state" ||
    !binding.recordIds?.length ||
    data.rows.length !== binding.recordIds.length
  )
    return fail("Incomplete intercompany link evidence");
  const expected = new Set(binding.recordIds);
  const allowed = new Set(binding.companyIds);
  const byIdentity = new Map(accounts.map((a) => [accountIdentityKey(a.member), a]));
  const removed = new Set<string>();
  const linkIds: number[] = [];
  for (const link of data.rows) {
    const destination = link.destinationCompanyId;
    const sourceAccount = link.sourceAccountId;
    const destinationAccount = link.destinationAccountId;
    if (
      !expected.delete(link.recordId) ||
      typeof destination !== "number" ||
      typeof sourceAccount !== "number" ||
      typeof destinationAccount !== "number" ||
      !Number.isSafeInteger(destination) ||
      !Number.isSafeInteger(sourceAccount) ||
      !Number.isSafeInteger(destinationAccount) ||
      destination <= 0 ||
      sourceAccount <= 0 ||
      destinationAccount <= 0 ||
      destination === link.companyId ||
      !allowed.has(link.companyId) ||
      !allowed.has(destination)
    )
      return fail("Invalid intercompany link");
    const a = accountIdentityKey({ companyId: link.companyId, accountKind: "ledger", accountId: sourceAccount });
    const b = accountIdentityKey({ companyId: destination, accountKind: "ledger", accountId: destinationAccount });
    const left = byIdentity.get(a);
    const right = byIdentity.get(b);
    if (!left || !right || removed.has(a) || removed.has(b)) return fail("Missing or overlapping elimination accounts");
    const x = left.amounts;
    const y = right.amounts;
    if (
      !x.opening.plus(y.opening).isZero() ||
      !x.closing.plus(y.closing).isZero() ||
      !x.movement.plus(y.movement).isZero() ||
      !x.debit.eq(y.credit) ||
      !x.credit.eq(y.debit)
    ) {
      return fail("Intercompany account pair does not reconcile in full");
    }
    removed.add(a);
    removed.add(b);
    linkIds.push(link.recordId);
  }
  if (expected.size) return fail("Missing required intercompany links");
  const excluded = accounts.filter((a) => removed.has(accountIdentityKey(a.member)));
  const retained = accounts.filter((a) => !removed.has(accountIdentityKey(a.member)));
  const before = combineAmounts(accounts.map((a) => a.amounts));
  const after = combineAmounts(retained.map((a) => a.amounts));
  const adjustment = combineAmounts(excluded.map((a) => a.amounts));
  for (const metric of FINANCIAL_METRICS) adjustment[metric] = adjustment[metric].neg();
  return {
    retained,
    evidence: {
      mode: "matched-full-account-pairs",
      linkIds: linkIds.sort((a, b) => a - b),
      eliminatedMembers: excluded.map((a) => a.member),
      before: formatAmounts(before),
      adjustment: formatAmounts(adjustment),
      after: formatAmounts(after),
    },
  };
}
