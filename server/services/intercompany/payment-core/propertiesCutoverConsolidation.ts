import { supplierCents } from "../supplierTransferReconciliation";
import { auditDigest } from "./cutoverAuditCore";
import type { ConsolidationReport } from "../../accounting/group-consolidation/groupConsolidationService";
import type { buildPropertiesCutoverWorkpaper } from "./propertiesCutoverWorkpaper";

type Workpaper = ReturnType<typeof buildPropertiesCutoverWorkpaper>;
type Report = Pick<
  ConsolidationReport,
  "asOfDate" | "fromDate" | "currency" | "companies" | "rows" | "pairs" | "eliminations" | "totals" | "certification"
>;

const cents = supplierCents;
function exactIds(ids: readonly number[]) {
  if (!ids.length || new Set(ids).size !== ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("Invalid independent report company scope");
  }
  return [...ids].sort((a, b) => a - b).join(",");
}

function assertConsolidationTotalsUnchanged(before: Report, after: Report) {
  const b = before.totals,
    a = after.totals;
  const fields = [
    "grossUnbalancedUsd",
    "adjustedUnbalancedUsd",
    "equityUsd",
    "periodResultBeforeInternalSalesEliminationUsd",
  ] as const;
  for (const key of fields) {
    if (cents(b[key]) !== cents(a[key])) throw new Error(`Independent consolidation changed ${key}`);
  }
  if (cents(b.assetsUsd) - cents(b.liabilitiesUsd) !== cents(a.assetsUsd) - cents(a.liabilitiesUsd)) {
    throw new Error("Independent consolidated net assets changed");
  }
  if (
    before.certification.unknownBalanceRows !== after.certification.unknownBalanceRows ||
    cents(before.certification.unknownAmountUsd) !== cents(after.certification.unknownAmountUsd)
  ) {
    throw new Error("Independent consolidation unknown balances changed");
  }
}

type CutoverPair = Workpaper["rows"][number];

function reportedPairDiffers(p: Report["pairs"][number], pair: CutoverPair) {
  return (
    p.exactPairKind !== pair.kind ||
    p.status !== "matched" ||
    p.reason !== null ||
    cents(p.differenceUsd) !== 0n ||
    cents(p.matchedUsd) !== cents(pair.matched) ||
    cents(p.appliedUsd) !== cents(pair.matched)
  );
}

function assertCutoverPairReported(after: Report, actual: Report["pairs"], pair: CutoverPair) {
  const key = "properties-cutover:" + pair.pairId;
  const p = actual.find((x) => x.exactPairKey === key);
  if (!p || reportedPairDiffers(p, pair)) throw new Error(`Independent exact reporting pair failed: ${key}`);
  const accountKey = (row: Report["rows"][number]) => row.companyId + ":" + row.accountKind + ":" + row.accountId;
  for (const [identity, balance] of [
    [pair.left, pair.leftBalance],
    [pair.right, pair.rightBalance],
  ]) {
    const rows = after.rows.filter((row) => accountKey(row) === identity);
    if (rows.length !== 1 || cents(rows[0].bookedUsd) !== cents(balance) || cents(rows[0].adjustedUsd) !== 0n) {
      throw new Error(`Independent consolidated account differs from cutover workpaper: ${identity}`);
    }
  }
  const [debitSide, creditSide] = cents(pair.leftBalance) > 0n ? [pair.right, pair.left] : [pair.left, pair.right];
  const entries = after.eliminations.filter((e) => e.exactPairKey === key);
  const sum = entries.reduce((n, e) => {
    const debit = e.debitCompanyId + ":" + (e.debitAccountKind ?? "ledger") + ":" + e.debitAccountId;
    const credit = e.creditCompanyId + ":" + (e.creditAccountKind ?? "ledger") + ":" + e.creditAccountId;
    if (debit !== debitSide || credit !== creditSide || e.posted !== false)
      throw new Error(`Independent elimination identity mismatch: ${key}`);
    return n + cents(e.amountUsd);
  }, 0n);
  if (sum !== cents(pair.matched)) throw new Error(`Independent elimination amount mismatch: ${key}`);
}

function reportedPairSetDiffers(actual: Report["pairs"], keys: Set<string>) {
  return (
    actual.length !== keys.size ||
    new Set(actual.map((p) => p.exactPairKey)).size !== keys.size ||
    actual.some((p) => p.exactPairKey == null || !keys.has(p.exactPairKey))
  );
}

/** Verify the actual GL report, not just the rehearsal's internal workpaper.
 * Existing unrelated differences remain visible. New exact cutover pairs may
 * not be missing, netted against another pair, or left unmatched.
 * The report remains provisional; this is not a statutory certification.
 */
export function assertPropertiesCutoverConsolidation(
  before: Report,
  after: Report,
  expected: Workpaper,
  companyIds: readonly number[]
) {
  const scope = exactIds(companyIds);
  for (const report of [before, after]) {
    if (exactIds(report.companies.map((c) => c.companyId)) !== scope || report.currency !== "USD") {
      throw new Error("Independent consolidation has a different company scope or currency");
    }
    if (!report.certification.historicalFxResolved)
      throw new Error("Independent consolidation has unresolved historical FX");
  }
  if (before.asOfDate !== after.asOfDate || before.fromDate !== after.fromDate)
    throw new Error("Independent consolidation period changed");
  assertConsolidationTotalsUnchanged(before, after);
  if (!expected.allPairsMatched) throw new Error("Cutover workpaper contains unmatched exact pairs");
  const actual = after.pairs.filter((p) => p.exactPairKey?.startsWith("properties-cutover:"));
  const keys = new Set(expected.rows.map((p) => "properties-cutover:" + p.pairId));
  if (keys.size !== expected.rows.length || reportedPairSetDiffers(actual, keys))
    throw new Error("Independent consolidation omitted or duplicated a cutover pair");
  for (const pair of expected.rows) assertCutoverPairReported(after, actual, pair);
  const evidence = {
    asOfDate: after.asOfDate,
    fromDate: after.fromDate,
    companyIds: [...companyIds].sort((x, y) => x - y),
    beforeTotals: before.totals,
    afterTotals: after.totals,
    beforeCertification: before.certification,
    afterCertification: after.certification,
    exactPairs: actual,
    checkedPairCount: actual.length,
    preservedNetAssets: true as const,
    preservedNetResult: true as const,
    passed: true as const,
    statutoryCertification: false as const,
    postingAuthorized: false as const,
  };
  return { ...evidence, digest: auditDigest(evidence) };
}
