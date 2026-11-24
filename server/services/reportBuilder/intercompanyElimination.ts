import {
  accountIdentityKey,
  type ReportAccountIdentity,
  type ReportSourceResult,
  type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";
import { FINANCIAL_METRICS, type FinancialSectionResult } from "@shared/reportBuilder/financialAnalysis";
import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { combineAmounts, formatAmounts, type Amounts } from "./financialAmounts";

export interface ConsolidationAccount {
  member: ReportAccountIdentity;
  amounts: Amounts;
}
function fail(message: string): never {
  throw new WorksheetLayoutError("FINANCIAL_DATA", message);
}

const positiveSafeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

function verifyLinkEvidence(binding: TemplateBinding, data: ReportSourceResult) {
  if (
    binding.source !== "intercompany-links" ||
    data.source !== "intercompany-links" ||
    data.basis !== "current-state" ||
    !binding.recordIds?.length ||
    data.rows.length !== binding.recordIds.length
  )
    fail("Incomplete intercompany link evidence");
}

/** Consume the expected link id and return the two reciprocal ledger identities it names. */
function linkLedgerKeys(link: ReportSourceRow, expected: Set<number>, allowed: ReadonlySet<number>) {
  const destination = link.destinationCompanyId;
  const sourceAccount = link.sourceAccountId;
  const destinationAccount = link.destinationAccountId;
  if (
    !expected.delete(link.recordId) ||
    !positiveSafeInteger(destination) ||
    !positiveSafeInteger(sourceAccount) ||
    !positiveSafeInteger(destinationAccount) ||
    destination === link.companyId ||
    !allowed.has(link.companyId) ||
    !allowed.has(destination)
  )
    return fail("Invalid intercompany link");
  return [
    accountIdentityKey({ companyId: link.companyId, accountKind: "ledger", accountId: sourceAccount }),
    accountIdentityKey({ companyId: destination, accountKind: "ledger", accountId: destinationAccount }),
  ] as const;
}

/** Both sides must cancel exactly at opening, closing and movement, with mirrored debit/credit. */
function verifyReciprocalPair(x: Amounts, y: Amounts) {
  if (
    !x.opening.plus(y.opening).isZero() ||
    !x.closing.plus(y.closing).isZero() ||
    !x.movement.plus(y.movement).isZero() ||
    !x.debit.eq(y.credit) ||
    !x.credit.eq(y.debit)
  ) {
    fail("Intercompany account pair does not reconcile in full");
  }
}

function eliminationResult(accounts: readonly ConsolidationAccount[], removed: ReadonlySet<string>, linkIds: number[]) {
  const excluded = accounts.filter((a) => removed.has(accountIdentityKey(a.member)));
  const retained = accounts.filter((a) => !removed.has(accountIdentityKey(a.member)));
  const before = combineAmounts(accounts.map((a) => a.amounts));
  const after = combineAmounts(retained.map((a) => a.amounts));
  const adjustment = combineAmounts(excluded.map((a) => a.amounts));
  for (const metric of FINANCIAL_METRICS) adjustment[metric] = adjustment[metric].neg();
  return {
    retained,
    evidence: {
      mode: "matched-full-account-pairs" as const,
      linkIds: linkIds.sort((a, b) => a - b),
      eliminatedMembers: excluded.map((a) => a.member),
      before: formatAmounts(before),
      adjustment: formatAmounts(adjustment),
      after: formatAmounts(after),
    },
  };
}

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
  verifyLinkEvidence(binding, data);
  const expected = new Set(binding.recordIds);
  const allowed = new Set(binding.companyIds);
  const byIdentity = new Map(accounts.map((a) => [accountIdentityKey(a.member), a]));
  const removed = new Set<string>();
  const linkIds: number[] = [];
  for (const link of data.rows) {
    const [a, b] = linkLedgerKeys(link, expected, allowed);
    const left = byIdentity.get(a);
    const right = byIdentity.get(b);
    if (!left || !right || removed.has(a) || removed.has(b)) return fail("Missing or overlapping elimination accounts");
    verifyReciprocalPair(left.amounts, right.amounts);
    removed.add(a);
    removed.add(b);
    linkIds.push(link.recordId);
  }
  if (expected.size) return fail("Missing required intercompany links");
  return eliminationResult(accounts, removed, linkIds);
}
