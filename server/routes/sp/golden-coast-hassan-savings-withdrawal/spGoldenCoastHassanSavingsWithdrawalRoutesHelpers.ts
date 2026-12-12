// Extracted from ./spGoldenCoastHassanSavingsWithdrawalRoutes.ts
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { accountingPostingRequests, bankAccounts, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import { db } from "../../../db";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { resultRows } from "../../../lib/queryResult";
import {
  getGoldenCoastAccountDefinition,
  type GoldenCoastAccountRole,
} from "../../../services/accounting/golden-coast-accounts/goldenCoastAccounts";
import {
  goldenCoastPhase9IdempotencyKey,
  goldenCoastPhase9SourceId,
  type GoldenCoastPhase9CashAccount,
  type GoldenCoastPhase9WithdrawalInput,
} from "../../../services/accounting/golden-coast/goldenCoastHassanSavingsWithdrawal";
import { type DbLike } from "../golden-coast-cutover-fifo/spGoldenCoastCutoverFifoRoutes";

const PHASE9_ROLE = "hassan_savings" as const satisfies GoldenCoastAccountRole;

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class GoldenCoastPhase9RouteError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "GC_PHASE9_WITHDRAWAL_INVALID", status = 400) {
    super(releaseDebtEnglish(message));
    this.name = "GoldenCoastPhase9RouteError";
    this.code = code;
    this.status = status;
  }
}

export async function resolveHassanSavingsAccount(
  conn: DbLike,
  companyId: number
): Promise<{ id: number; name: string; accountType: string }> {
  const definition = getGoldenCoastAccountDefinition(PHASE9_ROLE);
  const rows = await conn
    .select({ id: ledgerAccounts.id, name: ledgerAccounts.name, accountType: ledgerAccounts.accountType })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.subType, definition.subType),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .orderBy(asc(ledgerAccounts.id))
    .limit(2);

  if (rows.length !== 1) {
    throw new GoldenCoastPhase9RouteError(
      rows.length === 0
        ? "Hassan Savings is not configured; run Golden Coast account setup first"
        : "Hassan Savings is ambiguous; repair duplicate canonical accounts before withdrawing",
      "GC_PHASE9_ACCOUNT_INVALID",
      409
    );
  }
  const account = { id: Number(rows[0].id), name: String(rows[0].name), accountType: String(rows[0].accountType) };
  if (!definition.acceptedAccountTypes.includes(account.accountType)) {
    throw new GoldenCoastPhase9RouteError(
      `Hassan Savings must use account type ${definition.acceptedAccountTypes.join(" or ")}, not ${account.accountType}`,
      "GC_PHASE9_ACCOUNT_INVALID",
      409
    );
  }
  return account;
}

export async function validatePaymentAccount(
  conn: DbLike,
  companyId: number,
  account: GoldenCoastPhase9CashAccount
): Promise<void> {
  if (account.kind === "bank") {
    const [row] = await conn
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.id, account.id),
          eq(bankAccounts.companyId, companyId),
          eq(bankAccounts.active, true),
          isNull(bankAccounts.deletedAt)
        )
      )
      .limit(1);
    if (!row) {
      throw new GoldenCoastPhase9RouteError(
        "paymentAccount must reference an active bank account in the selected Golden Coast company",
        "GC_PHASE9_PAYMENT_ACCOUNT_INVALID",
        400
      );
    }
    return;
  }

  const [row] = await conn
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.id, account.id),
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt),
        inArray(ledgerAccounts.accountType, ["Cash", "Bank"])
      )
    )
    .limit(1);
  if (!row) {
    throw new GoldenCoastPhase9RouteError(
      "paymentAccount must reference an active Cash/Bank ledger account in the selected Golden Coast company",
      "GC_PHASE9_PAYMENT_ACCOUNT_INVALID",
      400
    );
  }
}

/** Credit-minus-debit is the withdrawable amount on the Hassan Savings loan at the requested accounting date. */
export async function hassanSavingsCreditBalance(
  conn: DbLike,
  companyId: number,
  accountId: number,
  cutoffDate?: string
): Promise<string> {
  const query = await conn.execute(sql`
    SELECT (
      CASE
        WHEN la.opening_balance_side = 'Dr' THEN -COALESCE(la.opening_balance, 0)::numeric
        ELSE COALESCE(la.opening_balance, 0)::numeric
      END
      + COALESCE((
        SELECT SUM(CAST(ve.credit_amount AS numeric) - CAST(ve.debit_amount AS numeric))
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id
        WHERE ve.ledger_account_id = ${accountId}
          AND v.company_id = ${companyId}
          AND v.deleted_at IS NULL
          AND COALESCE(v.optional, false) = false
          AND COALESCE(v.effective_date, v.voucher_date) <= COALESCE(${cutoffDate ?? null}::date, CURRENT_DATE)
      ), 0)
    )::text AS credit_minus_debit
    FROM ledger_accounts la
    WHERE la.id = ${accountId}
      AND la.company_id = ${companyId}
      AND la.active = true
      AND la.deleted_at IS NULL
    LIMIT 1
  `);
  const row = resultRows(query)[0];
  if (!row) {
    throw new GoldenCoastPhase9RouteError(
      "Hassan Savings disappeared while its balance was being read",
      "GC_PHASE9_ACCOUNT_INVALID",
      409
    );
  }
  return String(row.credit_minus_debit ?? "0");
}

function amountEquals(left: unknown, right: string): boolean {
  try {
    return new Decimal(String(left ?? "0")).equals(new Decimal(right));
  } catch {
    return false;
  }
}

async function loadVoucherEntries(tx: DatabaseTransaction, voucherId: number) {
  return tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
}

export async function findReplayedWithdrawal(
  tx: DatabaseTransaction,
  companyId: number,
  withdrawal: GoldenCoastPhase9WithdrawalInput,
  hassanSavingsAccountId: number,
  withdrawalDigest: string
) {
  const idempotencyKey = goldenCoastPhase9IdempotencyKey(companyId, withdrawal.clientRequestId);
  const [marker] = await tx
    .select({ voucherId: accountingPostingRequests.voucherId, sourceId: accountingPostingRequests.sourceId })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, idempotencyKey)
      )
    )
    .limit(1);
  if (!marker) return null;

  const expectedSourceId = goldenCoastPhase9SourceId(withdrawalDigest);
  if (String(marker.sourceId ?? "") !== expectedSourceId) {
    throw new GoldenCoastPhase9RouteError(
      "clientRequestId was already used for a different Hassan Savings withdrawal payload",
      "GC_PHASE9_IDEMPOTENCY_CONFLICT",
      409
    );
  }

  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(
      and(eq(vouchers.id, Number(marker.voucherId)), eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt))
    )
    .limit(1);
  if (!voucher) {
    throw new GoldenCoastPhase9RouteError(
      "The Phase 9 idempotency marker references a missing or deleted voucher",
      "GC_PHASE9_IDEMPOTENCY_INCONSISTENT",
      409
    );
  }
  const entries = await loadVoucherEntries(tx, Number(voucher.id));
  if (entries.length !== 2 || !amountEquals(voucher.totalAmount, withdrawal.amountUsd)) {
    throw new GoldenCoastPhase9RouteError(
      "The persisted Phase 9 voucher no longer matches its idempotency marker",
      "GC_PHASE9_IDEMPOTENCY_INCONSISTENT",
      409
    );
  }

  const savingsDebit = entries.find(
    (entry) =>
      Number(entry.ledgerAccountId ?? 0) === hassanSavingsAccountId &&
      amountEquals(entry.debitAmount, withdrawal.amountUsd) &&
      amountEquals(entry.creditAmount, "0")
  );
  const paymentCredit = entries.find((entry) => {
    const targetMatches =
      withdrawal.paymentAccount.kind === "bank"
        ? Number(entry.bankAccountId ?? 0) === withdrawal.paymentAccount.id
        : Number(entry.ledgerAccountId ?? 0) === withdrawal.paymentAccount.id;
    return (
      targetMatches && amountEquals(entry.creditAmount, withdrawal.amountUsd) && amountEquals(entry.debitAmount, "0")
    );
  });
  if (!savingsDebit || !paymentCredit) {
    throw new GoldenCoastPhase9RouteError(
      "The persisted Phase 9 voucher entries no longer match the requested withdrawal routing",
      "GC_PHASE9_IDEMPOTENCY_INCONSISTENT",
      409
    );
  }
  return { voucher, entries };
}
