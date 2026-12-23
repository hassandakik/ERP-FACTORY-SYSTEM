import { readConnectorVoucher } from "./ledgerVoucher";
import { and, eq } from "drizzle-orm";
import Decimal from "decimal.js";

import type { AccountingBinding, AccountingPlan } from "hmd-system-connector/accounting";
import type { Actor, Json } from "hmd-system-connector/security";
import { readConnectorReconciliation } from "../accounting/connectorAccountingReadService";
import {
  cashBankStatementDetailTx,
  matchCashBankLineTx,
  voidCashBankMatchTx,
} from "../accounting/cash-bank-reconciliation/cashBankReconciliationService";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { createDatabaseVoucherReversalLoader } from "../accounting/databaseVoucherReversalLoader";
import {
  assertExactReversalAllowedTx,
  buildExactVoucherReversal,
  reverseVoucherExactlyTx,
} from "../accounting/voucherReversal";
import { writeAuditEvent } from "../audit/auditService";
import { accountingCashBankMatches } from "@shared/schema";
import {
  asTransaction,
  authorizeAccountingMutation,
  authorizeAccountingReversal,
  databasePostingDependencies,
  errorChain,
  openPeriodRevision,
  revision,
  sameEffect,
  type ConnectorActor,
  type PostingLine,
} from "./accountingMutationSupport";

type ReverseRequest = { voucherId: number; expectedRevision: string; businessDate: string; reason: string };
type ReconciliationKey = "reconciliation_match" | "reconciliation_void";
type ReconciliationRequest = {
  statementLineId: number;
  expectedRevision: string;
  reason: string;
  voucherEntryId?: number;
  matchId?: number;
};
type ReconciliationState = {
  companyId: number;
  statementId: number;
  statementLineId: number;
  accountKind: "ledger" | "bank";
  accountId: number;
  currency: string;
  statementAmount: string;
  status: "unmatched" | "matched";
  matchId?: number;
  voucherEntryId?: number;
  voucherId?: number;
  entryAmount?: string;
  entryCurrency?: string;
  entryLive?: boolean;
};

const reversalLoader = createDatabaseVoucherReversalLoader();

function reversedLines(lines: readonly PostingLine[]): PostingLine[] {
  return lines.map((line) => ({ ...line, side: line.side === "debit" ? "credit" : "debit" }));
}

async function currentVoucher(context: unknown, companyId: number, voucherId: number) {
  const voucher = await readConnectorVoucher(asTransaction(context), companyId, voucherId);
  return { ...voucher, revision: revision(voucher) };
}

async function planReverseDetailed(context: unknown, companyId: number, request: ReverseRequest) {
  const tx = asTransaction(context);
  try {
    const original = await currentVoucher(context, companyId, request.voucherId);
    if (original.revision !== request.expectedRevision) {
      return { status: "blocked" as const, code: "stale_revision" as const };
    }
    await assertExactReversalAllowedTx(tx, companyId, request.voucherId);
    const locked = await reversalLoader.loadOriginalForUpdate({ tx, companyId, voucherId: request.voucherId });
    if (!locked) return { status: "blocked" as const, code: "invalid_state" as const };
    buildExactVoucherReversal({
      companyId,
      originalVoucherId: request.voucherId,
      original: locked,
      reversalVoucherNumber: `REV-${request.voucherId}`,
      reversalDate: request.businessDate,
      description: request.reason,
    });
    const periodRevision = await openPeriodRevision(tx, companyId, request.businessDate);
    const core = {
      companyId,
      periodRevision,
      businessDate: request.businessDate,
      effectiveDate: request.businessDate,
      currency: original.currency,
      ...("baseTotal" in original ? { baseTotal: original.baseTotal, exchangeRate: original.exchangeRate } : {}),
      voucherType: original.voucherType,
      sourceModule: "ERP" as const,
      sourceKey: `voucher-reversal:${companyId}:${request.voucherId}`,
      total: original.total,
      lines: reversedLines(original.lines as PostingLine[]),
      original,
    };
    return { status: "ready" as const, effect: { ...core, revision: revision(core) } };
  } catch (error: unknown) {
    const message = errorChain(error);
    if (/ACCOUNTING_PERIOD_CLOSED|period .*finalized|closed/i.test(message)) {
      return { status: "blocked" as const, code: "closed_period" as const };
    }
    if (/stock|rental|intercompany|workflow|immutable|cutover/i.test(message)) {
      return { status: "blocked" as const, code: "dependent_workflow" as const };
    }
    throw error;
  }
}

async function applyReverse(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  plan: { request: ReverseRequest; effect: Record<string, unknown> },
  idempotencyKey: string
) {
  if (!(await authorizeAccountingReversal(context, actor, companyId))) throw new Error("HMD reversal access revoked");
  const locked = await planReverseDetailed(context, companyId, plan.request);
  if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect))
    throw new Error("HMD approved plan changed");
  const tx = asTransaction(context);
  await assertExactReversalAllowedTx(tx, companyId, plan.request.voucherId);
  const posted = await reverseVoucherExactlyTx(
    tx,
    {
      companyId,
      originalVoucherId: plan.request.voucherId,
      reversalVoucherNumber: `REV-${plan.request.voucherId}`,
      reversalDate: plan.request.businessDate,
      description: plan.request.reason,
      actor: { userId: actor.employeeId, username: "hmd-connector", reason: plan.request.reason },
    },
    reversalLoader,
    databasePostingDependencies
  );
  const postedVoucherId = Number((posted.voucher as { id: number }).id);
  const actual = await readConnectorVoucher(tx, companyId, postedVoucherId);
  const original = await currentVoucher(context, companyId, plan.request.voucherId);
  verifyReversal(actual, original, plan.effect);
  if (!posted.replayed) {
    await writeAuditEvent(
      {
        userId: actor.employeeId,
        username: "hmd-connector",
        companyId,
        action: "reverse",
        tableName: "hmd_accounting_reversal",
        recordId: postedVoucherId,
        recordIdentifier: idempotencyKey,
        reason: plan.request.reason,
        changes: { approvedEffect: { new: plan.effect } },
      },
      tx
    );
  }
  return { receiptId: `accounting-voucher-reverse-${postedVoucherId}`, effect: plan.effect as Json };
}

async function currentReconciliation(context: unknown, companyId: number, statementLineId: number) {
  const value = (await readConnectorReconciliation(
    asTransaction(context),
    companyId,
    statementLineId
  )) as ReconciliationState;
  return { ...value, revision: revision(value) };
}

function ledgerDigest(detail: Awaited<ReturnType<typeof cashBankStatementDetailTx>>) {
  return revision(
    detail.bookEntries.map((entry) => ({
      entryId: entry.entryId,
      voucherId: entry.voucherId,
      amount: entry.amount,
      currency: entry.currency,
      currencyVerified: entry.currencyVerified,
    }))
  );
}

async function planReconciliationDetailed(
  context: unknown,
  companyId: number,
  key: ReconciliationKey,
  request: ReconciliationRequest
) {
  const tx = asTransaction(context);
  const current = await currentReconciliation(context, companyId, request.statementLineId);
  if (current.revision !== request.expectedRevision) {
    return { status: "blocked" as const, code: "stale_revision" as const };
  }
  const detail = await cashBankStatementDetailTx(tx, companyId, current.statementId);
  const periodRevision = await openPeriodRevision(tx, companyId, await companyBusinessDate(companyId, tx));
  const common = {
    companyId,
    revision: request.expectedRevision,
    periodRevision,
    statementId: current.statementId,
    statementLineId: current.statementLineId,
    accountKind: current.accountKind,
    accountId: current.accountId,
    currency: current.currency,
    statementAmount: current.statementAmount,
    ledgerDigest: ledgerDigest(detail),
  };
  if (key === "reconciliation_match") {
    if (current.status !== "unmatched") return { status: "blocked" as const, code: "already_matched" as const };
    const entry = detail.bookEntries.find((candidate) => candidate.entryId === request.voucherEntryId);
    if (!entry?.eligible || !entry.currencyVerified || entry.currency !== current.currency) {
      return { status: "blocked" as const, code: "invalid_state" as const };
    }
    const entryAmount = new Decimal(entry.amount).toFixed(2);
    if (entryAmount !== current.statementAmount)
      return { status: "blocked" as const, code: "amount_mismatch" as const };
    return {
      status: "ready" as const,
      effect: {
        ...common,
        voucherEntryId: entry.entryId,
        voucherId: entry.voucherId,
        entryAmount,
        entryCurrency: entry.currency,
        entryLive: true,
        before: "unmatched" as const,
        after: "matched" as const,
      },
    };
  }
  if (current.status !== "matched" || current.matchId !== request.matchId) {
    return { status: "blocked" as const, code: "invalid_state" as const };
  }
  return {
    status: "ready" as const,
    effect: {
      ...common,
      voucherEntryId: current.voucherEntryId,
      voucherId: current.voucherId,
      entryAmount: current.entryAmount,
      entryCurrency: current.entryCurrency,
      entryLive: true,
      matchId: current.matchId,
      before: "matched" as const,
      after: "voided" as const,
    },
  };
}

async function applyReconciliation(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  key: ReconciliationKey,
  plan: { request: ReconciliationRequest; effect: Record<string, unknown> }
) {
  if (!(await authorizeAccountingMutation(context, actor, companyId))) throw new Error("HMD accounting access revoked");
  const locked = await planReconciliationDetailed(context, companyId, key, plan.request);
  if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect))
    throw new Error("HMD approved plan changed");
  const tx = asTransaction(context);
  let receiptId: string;
  if (key === "reconciliation_match") {
    const matched = await matchCashBankLineTx(tx, {
      companyId,
      statementLineId: plan.request.statementLineId,
      voucherEntryId: Number(plan.request.voucherEntryId),
      reason: plan.request.reason,
      actor: { userId: actor.employeeId, username: "hmd-connector" },
    });
    receiptId = `accounting-reconciliation-match-${matched.matchId}`;
    const after = await currentReconciliation(context, companyId, plan.request.statementLineId);
    if (
      after.status !== "matched" ||
      after.voucherEntryId !== plan.request.voucherEntryId ||
      ledgerDigest(await cashBankStatementDetailTx(tx, companyId, after.statementId)) !== plan.effect.ledgerDigest
    ) {
      throw new Error("HMD reconciliation match read-back mismatch");
    }
  } else {
    await voidCashBankMatchTx(tx, {
      companyId,
      matchId: Number(plan.request.matchId),
      reason: plan.request.reason,
      actor: { userId: actor.employeeId, username: "hmd-connector" },
    });
    receiptId = `accounting-reconciliation-void-${plan.request.matchId}`;
    await verifyVoidedMatch(context, tx, companyId, plan);
  }
  return { receiptId, effect: plan.effect as Json };
}

function lifecycleBinding(
  input: { erpCommit: string },
  key: "voucher_reverse" | ReconciliationKey
): AccountingBinding<unknown> {
  return Object.freeze({
    key,
    reviewId: `erp-accounting-${key.replaceAll("_", "-")}-${input.erpCommit.slice(0, 12)}`,
    authorize: (context: unknown, actor: Actor, companyId: number) =>
      key === "voucher_reverse"
        ? authorizeAccountingReversal(context, actor as ConnectorActor, companyId)
        : authorizeAccountingMutation(context, actor as ConnectorActor, companyId),
    async plan(context: unknown, _actor: Actor, companyId: number, request: Json) {
      const planned =
        key === "voucher_reverse"
          ? await planReverseDetailed(context, companyId, request as ReverseRequest)
          : await planReconciliationDetailed(context, companyId, key, request as ReconciliationRequest);
      return planned.status === "ready" ? { status: planned.status, effect: planned.effect as Json } : planned;
    },
    applyTx(context: unknown, actor: Actor, companyId: number, plan: AccountingPlan, idempotencyKey: string) {
      return key === "voucher_reverse"
        ? applyReverse(
            context,
            actor as ConnectorActor,
            companyId,
            { request: plan.request as ReverseRequest, effect: plan.effect as Record<string, unknown> },
            idempotencyKey
          )
        : applyReconciliation(context, actor as ConnectorActor, companyId, key, {
            request: plan.request as ReconciliationRequest,
            effect: plan.effect as Record<string, unknown>,
          });
    },
  });
}

export function createHmdAccountingLifecycleBindings(input: {
  erpCommit: string;
}): readonly AccountingBinding<unknown>[] {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return (["voucher_reverse", "reconciliation_match", "reconciliation_void"] as const).map((key) =>
    lifecycleBinding(input, key)
  );
}

function verifyReversal(
  actual: Awaited<ReturnType<typeof readConnectorVoucher>>,
  original: Awaited<ReturnType<typeof currentVoucher>>,
  effect: unknown
) {
  const expected = effect as {
    businessDate: string;
    effectiveDate: string;
    voucherType: string;
    total: string;
    lines: PostingLine[];
    original: unknown;
  };
  if (
    !matchesCurrency(actual, original) ||
    actual.businessDate !== expected.businessDate ||
    actual.effectiveDate !== expected.effectiveDate ||
    actual.voucherType !== expected.voucherType ||
    actual.total !== expected.total ||
    !sameEffect(actual.lines, expected.lines) ||
    !sameEffect(original, expected.original)
  ) {
    throw new Error("HMD voucher reversal read-back mismatch");
  }
}

async function verifyVoidedMatch(
  context: unknown,
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  plan: { request: ReconciliationRequest; effect: Record<string, unknown> }
) {
  const after = await currentReconciliation(context, companyId, plan.request.statementLineId);
  const [match] = await tx
    .select({ voidedAt: accountingCashBankMatches.voidedAt })
    .from(accountingCashBankMatches)
    .where(
      and(
        eq(accountingCashBankMatches.companyId, companyId),
        eq(accountingCashBankMatches.id, Number(plan.request.matchId))
      )
    )
    .limit(1);
  if (
    after.status !== "unmatched" ||
    !match?.voidedAt ||
    ledgerDigest(await cashBankStatementDetailTx(tx, companyId, after.statementId)) !== plan.effect.ledgerDigest
  ) {
    throw new Error("HMD reconciliation void read-back mismatch");
  }
}

function matchesCurrency(
  actual: Awaited<ReturnType<typeof readConnectorVoucher>>,
  original: Awaited<ReturnType<typeof currentVoucher>>
) {
  return (
    actual.isReversal &&
    actual.currency === original.currency &&
    (!("baseTotal" in original) ||
      ("baseTotal" in actual &&
        actual.baseTotal === original.baseTotal &&
        actual.exchangeRate === original.exchangeRate))
  );
}
