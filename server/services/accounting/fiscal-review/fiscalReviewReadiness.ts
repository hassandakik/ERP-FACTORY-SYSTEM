// Extracted from ./fiscalReviewService.ts to keep that module under the source-size cap.
/** Read-only fiscal readiness: guard checks, trial balance and fingerprint. */
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { num, hashes, signoffRowsTx, type Row, type EvidenceRow, type FiscalReadiness } from "./fiscalReviewShared";
import { assessFiscalCloseReadiness } from "./assessFiscalCloseReadiness";

export async function fiscalReadinessTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    periodStartDate: string;
    periodEndDate: string;
    retainedEarningsAccountId: number;
  }
): Promise<FiscalReadiness> {
  const fiscalCloseReadiness = await assessFiscalCloseReadiness(input, tx);
  const { companyId, start, end, today, blockers, warnings, closures, last, next, trial, totals, protection } =
    fiscalCloseReadiness;
  const e = resultRows<EvidenceRow>(totals)[0];
  const g = resultRows<
    Row & {
      vouchers_guard: boolean;
      entries_guard: boolean;
      audit_guard: boolean;
      opening_guard: boolean;
      review_rls_guard: boolean;
    }
  >(protection)[0];
  const source = {
    postedVouchers: num(e?.posted_vouchers),
    postedVoucherLines: num(e?.posted_lines),
    sourceDigest: String(e?.lines_digest ?? ""),
    balancedVoucherErrors: num(e?.unbalanced_balanced_type),
    missingLedgerTargets: num(e?.missing_ledger_targets),
    nonUsdUntranslatedLines: num(e?.non_usd_untranslated),
    pnlBaseAmountMismatchLines: num(e?.pnl_base_mismatch),
    optionalVouchers: num(e?.optional_vouchers),
    postingsWithoutActor: num(e?.postings_without_actor),
  };
  const protections = {
    voucherDateGuardInstalled: g?.vouchers_guard === true,
    entryDateGuardInstalled: g?.entries_guard === true,
    auditChainInstalled: g?.audit_guard === true,
    openingBalanceGuardInstalled: g?.opening_guard === true,
    reviewMetadataCompanyRlsInstalled: g?.review_rls_guard === true,
  };
  if (source.balancedVoucherErrors)
    blockers.push(`${source.balancedVoucherErrors} live voucher(s) of balanced types have unequal debit and credit`);
  if (source.missingLedgerTargets)
    blockers.push(`${source.missingLedgerTargets} posted line(s) target another company's or a missing ledger account`);
  if (source.nonUsdUntranslatedLines)
    blockers.push(
      `${source.nonUsdUntranslatedLines} foreign-currency lines lack a historical USD base on a nonzero debit/credit side`
    );
  if (source.pnlBaseAmountMismatchLines)
    blockers.push(
      `${source.pnlBaseAmountMismatchLines} income/expense lines have historical USD base amounts different from legacy debit/credit; the existing close writer must be reviewed before certification`
    );
  if (
    !protections.voucherDateGuardInstalled ||
    !protections.entryDateGuardInstalled ||
    !protections.auditChainInstalled ||
    !protections.openingBalanceGuardInstalled
  )
    blockers.push(
      "A required closed-period, master-opening or audit-hash trigger is missing, disabled or on the wrong table"
    );
  if (!protections.reviewMetadataCompanyRlsInstalled)
    blockers.push(
      "Fiscal approval tables require ENABLE and FORCE RLS with company-scope policies before independent review"
    );
  if (source.optionalVouchers)
    warnings.push(
      `${source.optionalVouchers} optional vouchers dated through the period end are excluded from posted books`
    );
  if (source.postingsWithoutActor)
    warnings.push(
      `${source.postingsWithoutActor} older vouchers have no creator identity; audit actor provenance incomplete`
    );
  warnings.push(
    "Retrospective live-source and present master opening values are not an immutable historical knowledge-at-date snapshot."
  );
  warnings.push(
    "Factory operational WIP/raw/finished historic cost, intercompany profit eliminations, rental contracts, bank matching and all original FX bases require separate signoff where applicable."
  );
  const fingerprint = hashes({
    companyId,
    start,
    end,
    retainedEarningsAccountId: input.retainedEarningsAccountId,
    latestClosedEnd: last,
    trial: {
      totals: trial.totals,
      components: trial.differenceComponents,
      assumptions: trial.openingSidesAssumed,
      rows: trial.rows.map((r) => [
        r.kind,
        r.id,
        r.code,
        r.accountType,
        r.openingDebit,
        r.openingCredit,
        r.periodDebit,
        r.periodCredit,
        r.closingDebit,
        r.closingCredit,
      ]),
    },
    source,
    protections,
    blockers,
    warnings,
  });
  const signoffs = await signoffRowsTx(tx, companyId, start, end, input.retainedEarningsAccountId);
  const valid = signoffs.filter((x) => !x.revoked_at && x.evidence_hash === fingerprint);
  const accountant = valid.find((s) => s.review_kind === "ACCOUNTING");
  const owner = valid.find((s) => s.review_kind === "OWNER" && s.reviewer_id !== accountant?.reviewer_id);
  const ready = blockers.length === 0 && !!accountant && !!owner;
  return {
    companyId,
    periodStartDate: start,
    periodEndDate: end,
    retainedEarningsAccountId: input.retainedEarningsAccountId,
    businessDate: today,
    evidenceHash: fingerprint,
    reviewedCloseReady: ready,
    eligibleForSignoff: blockers.length === 0,
    trialBalance: {
      balanced: trial.balanced,
      differenceUsd: trial.unexplainedDifference,
      openingDifferenceUsd: trial.differenceComponents.openingBalances,
      singleSidedStockDifferenceUsd: trial.differenceComponents.singleSidedStockVouchers,
      otherDifferenceUsd: trial.differenceComponents.otherUnbalancedVouchers,
      assumedOpeningSides: trial.openingSidesAssumed,
    },
    source,
    history: {
      latestClosedEnd: last,
      expectedNextStart: next,
      closedPeriods: closures.map((c) => ({
        id: num(c.id),
        from: c.period_start_date,
        to: c.period_end_date,
        voucherId: num(c.closing_voucher_id),
        netIncomeUsd: c.net_income,
      })),
      historicalScope: "live_source_as_of",
    },
    protections,
    signoffs: signoffs.map((s) => ({
      id: num(s.id),
      kind: s.review_kind,
      reviewerId: s.reviewer_id,
      reviewerName: s.reviewer_name,
      reviewedAt: s.reviewed_at,
      note: s.note,
      current: !s.revoked_at && s.evidence_hash === fingerprint,
    })),
    blockers,
    warnings,
    certified: false,
  };
}
