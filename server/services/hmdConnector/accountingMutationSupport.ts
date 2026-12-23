import { approvedRate } from "./purchaseExtensions";
import { verifyForeignPosting } from "./foreignPosting";
import { sameEffect } from "./effectRevision";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, sql } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import type { VoucherEntryInsertFields } from "../accounting/account/accountingTypes";
import {
  PostingValidationError,
  postBalancedVoucherTx,
  type CentralPostingRequest,
} from "../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../accounting/database-posting-dependencies/databasePostingDependencies";
import { buildManualJournalPostingRequest } from "../accounting/manualJournalPosting";
import { buildPaymentReceiptPostingRequest } from "../accounting/payment-receipt/paymentReceiptPosting";
import { readConnectorVoucher } from "../accounting/connectorAccountingReadService";
import { writeAuditEvent } from "../audit/auditService";
import { customers } from "@shared/schema";
import { authorizeAccounting } from "./accountingReadBindings";

export type ConnectorActor = { employeeId: string };
export type TargetKind = "ledger" | "bank" | "customer" | "supplier";
export type PostingKey = "journal_post" | "receipt_post" | "payment_post";
export type PostingLine = {
  targetKind: TargetKind;
  targetId: number;
  side: "debit" | "credit";
  amount: string;
  narration: string;
};
export type JournalRequest = {
  businessDate: string;
  currency: string;
  exchangeRate?: string;
  clientReference: string;
  reason: string;
  lines: PostingLine[];
};
export type CashRequest = {
  businessDate: string;
  currency: string;
  exchangeRate?: string;
  clientReference: string;
  reason: string;
  cashAccountKind: "ledger" | "bank";
  cashAccountId: number;
  counterpartKind: TargetKind;
  counterpartId: number;
  amount: string;
};
export type PostingRequest = JournalRequest | CashRequest;
export type PostingEffect = {
  companyId: number;
  revision: string;
  periodRevision: string;
  businessDate: string;
  effectiveDate: string;
  currency: string;
  exchangeRate?: string;
  baseTotal?: string;
  voucherType: "Journal" | "Receipt" | "Payment";
  sourceModule: "ERP";
  sourceKey: string;
  total: string;
  lines: PostingLine[];
};

export const databasePostingDependencies = createDatabasePostingDependencies();
const FINANCIAL_FIELDS = [
  "fld_account_balances",
  "fld_bank_balance",
  "fld_customer_balance",
  "fld_supplier_balance",
] as const;

export function asTransaction(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return connectorTransaction(context as PoolClient);
}

export function revision(value: unknown): string {
  return `hmd-${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

export { sameEffect } from "./effectRevision";

export function errorChain(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);
    messages.push(current.message);
    current = (current as Error & { cause?: unknown }).cause;
  }
  return messages.join(" | ");
}

export function money(value: string): string {
  const amount = new Decimal(value);
  if (!amount.isFinite() || amount.isNegative() || amount.decimalPlaces() > 2) {
    throw new PostingValidationError("POSTING_AMOUNT_INVALID", "HMD amount must be nonnegative exact cents");
  }
  return amount.toFixed(2);
}

export async function authorizeAccountingMutation(
  context: unknown,
  actor: ConnectorActor,
  companyId: number
): Promise<boolean> {
  return authorizeAccountingRoles(context, actor, companyId, ["Admin", "Developer", "Owner"]);
}

export async function authorizeAccountingReversal(
  context: unknown,
  actor: ConnectorActor,
  companyId: number
): Promise<boolean> {
  return authorizeAccountingRoles(context, actor, companyId, ["Admin", "Owner"]);
}

async function authorizeAccountingRoles(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  roles: readonly string[]
): Promise<boolean> {
  if (!(await authorizeAccounting(context, actor, companyId, FINANCIAL_FIELDS))) return false;
  const membership = await (context as PoolClient).query<{ role: string }>(
    `SELECT role FROM user_company_roles WHERE user_id=$1 AND company_id=$2 ORDER BY id LIMIT 1`,
    [actor.employeeId, companyId]
  );
  return roles.includes(membership.rows[0]?.role ?? "");
}

export async function openPeriodRevision(tx: DbTransaction, companyId: number, businessDate: string) {
  // The canonical guard raises on a closed date. Keep that refusal inside a
  // savepoint so a read-only preview can return a blocked plan without leaving
  // the caller-owned security transaction aborted.
  await tx.execute(sql`SAVEPOINT hmd_accounting_date_guard`);
  try {
    await tx.execute(sql`SELECT erp_assert_accounting_date_open(${companyId},${businessDate}::date)`);
    await tx.execute(sql`RELEASE SAVEPOINT hmd_accounting_date_guard`);
  } catch (error: unknown) {
    await tx.execute(sql`ROLLBACK TO SAVEPOINT hmd_accounting_date_guard`);
    await tx.execute(sql`RELEASE SAVEPOINT hmd_accounting_date_guard`);
    throw error;
  }
  return revision({ companyId, businessDate, open: true });
}

async function rejectCustomerOwnedLedger(
  tx: DbTransaction,
  companyId: number,
  targetKind: TargetKind,
  targetId: number
) {
  if (targetKind !== "ledger") return;
  const [customer] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.companyId, companyId), eq(customers.ledgerAccountId, targetId)))
    .limit(1);
  if (customer) {
    throw new PostingValidationError(
      "POSTING_TARGET_INVALID",
      `Ledger ${targetId} is customer-owned and must be addressed as a customer target`
    );
  }
}

async function resolveTarget(tx: DbTransaction, companyId: number, kind: string, id: number) {
  const field: Record<TargetKind, keyof VoucherEntryInsertFields> = {
    ledger: "ledgerAccountId",
    bank: "bankAccountId",
    customer: "customerId",
    supplier: "supplierId",
  };
  if (!(kind in field)) throw new PostingValidationError("POSTING_TARGET_INVALID", "Unsupported HMD account target");
  await rejectCustomerOwnedLedger(tx, companyId, kind as TargetKind, id);
  return { [field[kind as TargetKind]]: id } as VoucherEntryInsertFields;
}

function logicalSourceKey(companyId: number, key: PostingKey, request: PostingRequest) {
  return `phase8:${companyId}:${key}:${request.clientReference}`;
}

async function buildCanonicalPosting(
  tx: DbTransaction,
  actor: ConnectorActor,
  companyId: number,
  key: PostingKey,
  request: PostingRequest
): Promise<CentralPostingRequest> {
  const source = logicalSourceKey(companyId, key, request);
  if (key === "journal_post") {
    const journal = request as JournalRequest;
    for (const line of journal.lines) await rejectCustomerOwnedLedger(tx, companyId, line.targetKind, line.targetId);
    return buildManualJournalPostingRequest({
      companyId,
      voucherDate: journal.businessDate,
      effectiveDate: journal.businessDate,
      currency: journal.currency,
      exchangeRate: journal.exchangeRate ?? null,
      clientRequestId: source,
      notes: null,
      entries: journal.lines.map((line) => ({
        type: line.side === "debit" ? "DR" : "CR",
        accountType: line.targetKind,
        accountId: line.targetId,
        amount: line.amount,
        narration: line.narration || null,
      })),
      actor: { userId: actor.employeeId, username: "hmd-connector", reason: journal.reason },
    }).request;
  }
  const cash = request as CashRequest;
  const built = await buildPaymentReceiptPostingRequest({
    companyId,
    voucherType: key === "receipt_post" ? "Receipt" : "Payment",
    voucherDate: cash.businessDate,
    effectiveDate: cash.businessDate,
    currency: cash.currency,
    exchangeRate: cash.exchangeRate ?? null,
    clientRequestId: source,
    paymentAccountType: cash.cashAccountKind,
    paymentAccountId: cash.cashAccountId,
    paymentAccountNarration: null,
    entries: [{ accountType: cash.counterpartKind, accountId: cash.counterpartId, amount: cash.amount }],
    notes: null,
    actor: { userId: actor.employeeId, username: "hmd-connector", reason: cash.reason },
    resolveTarget: (kind, id) => resolveTarget(tx, companyId, kind, id),
  });
  if (key === "payment_post") {
    // The connector contract always presents the selected cash/bank leg first.
    // The canonical builder emits the debit counterpart first for a payment;
    // entry order has no accounting meaning, so normalize it before approval.
    return { ...built.request, entries: [built.request.entries[1], built.request.entries[0]] };
  }
  return built.request;
}

function requestedLines(key: PostingKey, request: PostingRequest): PostingLine[] {
  if (key === "journal_post")
    return (request as JournalRequest).lines.map((line) => ({ ...line, amount: money(line.amount) }));
  const cash = request as CashRequest;
  const receipt = key === "receipt_post";
  return [
    {
      targetKind: cash.cashAccountKind,
      targetId: cash.cashAccountId,
      side: receipt ? "debit" : "credit",
      amount: money(cash.amount),
      narration: "",
    },
    {
      targetKind: cash.counterpartKind,
      targetId: cash.counterpartId,
      side: receipt ? "credit" : "debit",
      amount: money(cash.amount),
      narration: "",
    },
  ];
}

export async function planPostingDetailed(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  key: PostingKey,
  request: PostingRequest
) {
  const tx = asTransaction(context);
  try {
    const periodRevision = await openPeriodRevision(tx, companyId, request.businessDate);
    const rate = "exchangeRate" in request ? request.exchangeRate : undefined;
    if (!(await approvedRate(tx, companyId, request.businessDate, request.currency, rate)))
      return { status: "blocked" as const, code: "unsupported_currency" as const };
    const canonical = await buildCanonicalPosting(tx, actor, companyId, key, request);
    await databasePostingDependencies.ownership.validateVoucherOwnership({
      tx,
      companyId,
      voucher: canonical.voucher,
      entries: canonical.entries,
    });
    const lines = requestedLines(key, request);
    const total = lines
      .filter((line) => line.side === "debit")
      .reduce((sum, line) => sum.plus(line.amount), new Decimal(0))
      .toFixed(2);
    const core = {
      companyId,
      periodRevision,
      businessDate: request.businessDate,
      effectiveDate: request.businessDate,
      currency: request.currency,
      ...(rate ? { exchangeRate: rate, baseTotal: new Decimal(String(canonical.voucher.totalAmount)).toFixed(6) } : {}),
      voucherType: (key === "journal_post" ? "Journal" : key === "receipt_post" ? "Receipt" : "Payment") as
        "Journal" | "Receipt" | "Payment",
      sourceModule: "ERP" as const,
      sourceKey: logicalSourceKey(companyId, key, request),
      total,
      lines,
    };
    return { status: "ready" as const, effect: { ...core, revision: revision(core) }, canonical };
  } catch (error: unknown) {
    return postingFailure(error);
  }
}

export async function applyPosting(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  {
    key,
    plan,
    idempotencyKey,
  }: { key: PostingKey; plan: { request: PostingRequest; effect: PostingEffect }; idempotencyKey: string },
  requireNew = false
) {
  if (!(await authorizeAccountingMutation(context, actor, companyId))) throw new Error("HMD accounting access revoked");
  const locked = await planPostingDetailed(context, actor, companyId, key, plan.request);
  if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect))
    throw new Error("HMD approved plan changed");
  const tx = asTransaction(context);
  const posted = await postBalancedVoucherTx(tx, locked.canonical, databasePostingDependencies);
  if (requireNew && posted.replayed) throw new Error("Linked payment already posted");
  const actual =
    plan.effect.currency === "USD"
      ? await readConnectorVoucher(tx, companyId, Number(posted.voucher.id))
      : await verifyForeignPosting(tx, companyId, Number(posted.voucher.id), plan.effect);
  const readBack: PostingEffect = {
    ...plan.effect,
    companyId: actual.companyId,
    businessDate: actual.businessDate,
    effectiveDate: actual.effectiveDate,
    currency: actual.currency,
    voucherType: actual.voucherType as PostingEffect["voucherType"],
    sourceModule: actual.sourceModule,
    total: actual.total,
    lines: actual.lines as PostingLine[],
  };
  verifyPostedEffect(readBack, plan.effect);
  if (!posted.replayed) {
    await writeAuditEvent(
      {
        userId: actor.employeeId,
        username: "hmd-connector",
        companyId,
        action: "create",
        tableName: "hmd_accounting_posting",
        recordId: Number(posted.voucher.id),
        recordIdentifier: idempotencyKey,
        reason: plan.request.reason,
        changes: { approvedEffect: { new: plan.effect } },
      },
      tx
    );
  }
  return { receiptId: `accounting-${key}-${posted.voucher.id}`, effect: readBack };
}

function postingFailure(error: unknown) {
  const code = error instanceof PostingValidationError ? error.code : "";
  const message = errorChain(error);
  if (code.includes("UNBALANCED")) return { status: "blocked" as const, code: "unbalanced" as const };
  if (code.includes("CURRENCY")) return { status: "blocked" as const, code: "unsupported_currency" as const };
  if (code.includes("IDEMPOTENCY")) return { status: "blocked" as const, code: "duplicate_source" as const };
  if (code.includes("TARGET") || code.includes("OWNED"))
    return { status: "blocked" as const, code: "invalid_account" as const };
  if (/ACCOUNTING_PERIOD_CLOSED|period .*finalized|closed/i.test(message)) {
    return { status: "blocked" as const, code: "closed_period" as const };
  }
  throw error;
}

function verifyPostedEffect(readBack: PostingEffect, expected: PostingEffect) {
  if (readBack.lines.length !== expected.lines.length) {
    throw new Error("HMD accounting posting read-back mismatch: line-count");
  }
  for (const [index, expectedLine] of expected.lines.entries()) {
    const actualLine = readBack.lines[index];
    for (const field of Object.keys(expectedLine) as Array<keyof PostingLine>) {
      if (!sameEffect(actualLine[field], expectedLine[field])) {
        throw new Error(`HMD accounting posting read-back mismatch: line-${index}-${field}`);
      }
    }
  }
  for (const field of Object.keys(expected) as Array<keyof PostingEffect>) {
    if (field === "lines") continue;
    if (!sameEffect(readBack[field], expected[field])) {
      throw new Error(`HMD accounting posting read-back mismatch: ${field}`);
    }
  }
}
