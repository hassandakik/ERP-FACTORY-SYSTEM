import { and, eq, sql } from "drizzle-orm";
import {
  accountStatementHandoverVouchers,
  accountStatementHandovers,
  auditLog,
  customers,
  ledgerAccounts,
  vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { getPartyBalance } from "../balances/ledgerBalanceEngine";
import { postErpEntriesTx } from "../erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { AccountMigrationConflict } from "./accountMigrationConflict";
import {
  currencyTotals,
  mirrorEntries,
  openingEntries,
  reversalEntries,
  type HandoverSourceLine,
} from "./statementHandoverPlan";
import { previewStatementHandoverTx, type StatementHandoverInput } from "./statementHandoverPreview";
import { recordFreightStatementHandoverTx } from "./statementHandoverFreight";
import { relinkHandoverTx } from "./statementHandoverLinks";
import { defined } from "@shared/defined";

export const STATEMENT_HANDOVER_ACTION = "ACCOUNT_STATEMENT_HANDOVER";
export type StatementHandoverActor = { userId: string; username: string };

async function lockPair(tx: DbTransaction, a: number, b: number) {
  for (const id of [a, b].sort((x, y) => x - y)) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('account-migration'), ${id})`);
  }
}

async function liveLines(tx: DbTransaction, companyId: number, ledgerId: number, customerId: number | null) {
  const rows = await tx.execute<Parameters<typeof currencyTotals>[0][number]>(sql`
    SELECT e.debit_amount AS "debitAmount", e.credit_amount AS "creditAmount", e.transaction_currency AS "transactionCurrency",
           e.transaction_debit_amount AS "transactionDebitAmount", e.transaction_credit_amount AS "transactionCreditAmount",
           e.base_debit_amount AS "baseDebitAmount", e.base_credit_amount AS "baseCreditAmount"
      FROM public.voucher_entries e JOIN public.vouchers v ON v.id=e.voucher_id
     WHERE (e.ledger_account_id=${ledgerId} OR (e.ledger_account_id IS NULL AND e.customer_id=${customerId ?? -1}))
       AND v.company_id=${companyId} AND NOT v.optional AND v.deleted_at IS NULL`);
  return rows.rows;
}

/**
 * Posts one reviewed handover in the caller's transaction. Every write goes
 * through the central posting engine (identity, balance, closed-period and
 * audit guards); any failed check throws and the whole handover rolls back.
 */
export async function executeStatementHandoverTx(
  tx: DbTransaction,
  input: StatementHandoverInput & { expectedDigest: string },
  actor: StatementHandoverActor
) {
  const { sourceCompanyId: src, destinationCompanyId: dest, accountId } = input;
  await lockPair(tx, src, dest);
  const preview = await previewStatementHandoverTx(tx, input);
  if (preview.digest !== input.expectedDigest) {
    throw new AccountMigrationConflict(
      "The account changed after the preview; preview it again and review the new figures."
    );
  }
  const d = preview.data;
  const reason = `Reviewed statement handover ${d.original.code} (#${accountId}) to ${d.destinationCompanyName}; original vouchers preserved`;
  const postingActor = { userId: actor.userId, username: actor.username, reason };

  await assertTransactionCompanyScope(tx, dest);
  const [successor] = await tx
    .insert(ledgerAccounts)
    .values({
      companyId: dest,
      code: d.successor.code,
      name: d.successor.name,
      accountType: d.original.accountType,
      subType: d.original.subType,
      openingBalance: "0",
      openingBalanceSide: d.original.openingBalanceSide ?? null,
      active: true,
    })
    .returning();
  let successorCustomerId: number | null = null;
  if (d.customer) {
    const [original] = await tx.select().from(customers).where(eq(customers.id, d.customer.id));
    const [created] = await tx
      .insert(customers)
      .values({
        companyId: dest,
        code: d.customer.successorCode,
        legalName: original.legalName,
        phone: original.phone,
        ledgerAccountId: successor.id,
        openingBalance: "0",
        openingBalanceSide: original.openingBalanceSide,
        statementNote: original.statementNote,
        paymentTermsDays: original.paymentTermsDays,
        active: true,
      })
      .returning();
    successorCustomerId = created.id;
  }
  const targets = {
    originalAccountId: accountId,
    originalCustomerId: d.customer?.id ?? null,
    successorAccountId: successor.id,
    successorCustomerId,
  };

  const pairs: {
    role: "opening" | "mirror";
    sourceVoucherId: number | null;
    reversalVoucherId: number;
    mirrorVoucherId: number;
  }[] = [];
  const post = async (
    companyId: number,
    key: string,
    voucher: {
      date: string;
      effectiveDate: string | null;
      description: string;
      currency: string;
      exchangeRate: string | null;
    },
    entries: ReturnType<typeof mirrorEntries>
  ) => {
    await assertTransactionCompanyScope(tx, companyId);
    const result = await postErpEntriesTx(tx, {
      companyId,
      voucherType: "Journal",
      voucherDate: voucher.date,
      effectiveDate: voucher.effectiveDate,
      description: voucher.description,
      currency: voucher.currency,
      exchangeRate: voucher.exchangeRate,
      sourceModule: "ERP",
      entries,
      source: { type: "account-statement-handover", id: `${src}:${dest}:${accountId}:${key}` },
      actor: postingActor,
    });
    if (result.replayed)
      throw new AccountMigrationConflict(
        "A handover journal for this account already exists; it must not be posted twice."
      );
    return result.voucher.id;
  };

  const opening = openingEntries(
    d.balance.masterOpening,
    targets,
    { source: d.clearing.sourceAccountId, destination: d.clearing.destinationAccountId },
    `Opening balance of ${d.customer ? d.customer.legalName : d.original.name} carried from ${d.sourceCompanyName}`,
    d.destinationCompanyName
  );
  if (opening) {
    const header = { date: d.firstDate, effectiveDate: null, currency: "USD", exchangeRate: null };
    const mirrorVoucherId = await post(
      dest,
      "opening:mirror",
      { ...header, description: `Opening balance carried from ${d.sourceCompanyName} ${d.original.code}` },
      opening.mirror
    );
    const reversalVoucherId = await post(
      src,
      "opening:reversal",
      { ...header, description: `Opening balance handed over to ${d.destinationCompanyName} ${d.successor.code}` },
      opening.reversal
    );
    pairs.push({ role: "opening", sourceVoucherId: null, reversalVoucherId, mirrorVoucherId });
  }

  const byVoucher = new Map<
    number,
    { voucher: (typeof preview.lines)[number]["voucher"]; lines: HandoverSourceLine[] }
  >();
  for (const hit of preview.lines) {
    const group = byVoucher.get(hit.voucher.id) ?? { voucher: hit.voucher, lines: [] };
    group.lines.push(hit.entry as HandoverSourceLine);
    byVoucher.set(hit.voucher.id, group);
  }
  for (const { voucher, lines } of byVoucher.values()) {
    const header = {
      date: String(voucher.voucherDate),
      effectiveDate: voucher.effectiveDate ? String(voucher.effectiveDate) : null,
      currency: voucher.currency || "USD",
      exchangeRate: voucher.exchangeRate ? String(voucher.exchangeRate) : null,
    };
    const original = `${voucher.voucherNumber}${voucher.description ? ` — ${voucher.description}` : ""}`;
    const mirrorVoucherId = await post(
      dest,
      `${voucher.id}:mirror`,
      { ...header, description: `${d.sourceCompanyName} ${original}` },
      mirrorEntries(lines, targets, d.clearing.destinationAccountId)
    );
    const reversalVoucherId = await post(
      src,
      `${voucher.id}:reversal`,
      { ...header, description: `Handed over to ${d.destinationCompanyName}: ${original}` },
      reversalEntries(lines, d.clearing.sourceAccountId, d.destinationCompanyName)
    );
    pairs.push({ role: "mirror", sourceVoucherId: voucher.id, reversalVoucherId, mirrorVoucherId });
  }

  // New activity belongs to the successor; the original keeps its statement.
  await assertTransactionCompanyScope(tx, src);
  await tx
    .update(ledgerAccounts)
    .set({ active: false })
    .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, src)));
  if (d.customer)
    await tx
      .update(customers)
      .set({ active: false })
      .where(and(eq(customers.id, d.customer.id), eq(customers.companyId, src)));

  // Postconditions, before anything is recorded or committed.
  const kind = d.customer ? ("customer" as const) : ("ledger" as const);
  const [after, moved, clearingSource, clearingDestination] = await Promise.all([
    getPartyBalance(tx, { companyId: src, kind, id: d.customer ? d.customer.id : accountId }),
    getPartyBalance(tx, {
      companyId: dest,
      kind,
      id: d.customer ? defined(successorCustomerId, "successor customer id") : successor.id,
    }),
    getPartyBalance(tx, { companyId: src, kind: "ledger", id: d.clearing.sourceAccountId }),
    getPartyBalance(tx, { companyId: dest, kind: "ledger", id: d.clearing.destinationAccountId }),
  ]);
  const closing = toMoney(d.balance.closing);
  if (!after || !toMoney(after.closing).isZero())
    throw new AccountMigrationConflict(`The original account did not close to zero (${after?.closing ?? "missing"}).`);
  if (!moved || !toMoney(moved.closing).eq(closing))
    throw new AccountMigrationConflict(
      `The successor balance ${moved?.closing ?? "missing"} differs from the original ${d.balance.closing}.`
    );
  if (
    !toMoney(clearingSource?.closing ?? "0")
      .minus(toMoney(d.clearing.sourceBalance))
      .eq(closing) ||
    !toMoney(clearingDestination?.closing ?? "0")
      .minus(toMoney(d.clearing.destinationBalance))
      .eq(closing.negated())
  ) {
    throw new AccountMigrationConflict("The clearing pair did not move by equal and opposite amounts.");
  }
  const successorCurrencies = currencyTotals(await liveLines(tx, dest, successor.id, successorCustomerId));
  const expected = { ...d.perCurrency };
  if (opening) {
    const usd = expected.USD ?? { native: "0.00", base: "0.00", lines: 0 };
    const add = toMoney(d.balance.masterOpening);
    expected.USD = {
      native: toMoney(usd.native).plus(add).toFixed(2),
      base: toMoney(usd.base).plus(add).toFixed(2),
      lines: usd.lines + 1,
    };
  }
  if (JSON.stringify(successorCurrencies) !== JSON.stringify(expected)) {
    throw new AccountMigrationConflict("Per-currency totals of the successor differ from the original statement.");
  }
  const originalCurrencies = currencyTotals(await liveLines(tx, src, accountId, d.customer?.id ?? null));
  const openingAdd = (currency: string) => (currency === "USD" ? toMoney(d.balance.masterOpening) : toMoney(0));
  if (
    Object.entries(originalCurrencies).some(
      ([currency, row]) =>
        !toMoney(row.native).plus(openingAdd(currency)).isZero() ||
        !toMoney(row.base).plus(openingAdd(currency)).isZero()
    )
  ) {
    throw new AccountMigrationConflict("The original account does not net to zero in every currency.");
  }

  const relinked = await relinkHandoverTx(tx, d.links, accountId, dest, successor.id);
  const receipt = {
    ...d,
    reviewDigest: preview.digest,
    successorAccountId: successor.id,
    successorCustomerId,
    pairs,
    relinked,
    originalCurrenciesAfter: originalCurrencies,
    successorCurrencies,
    balancesAfter: {
      original: after.closing,
      successor: moved.closing,
      sourceClearing: clearingSource?.closing,
      destinationClearing: clearingDestination?.closing,
    },
  };
  await assertTransactionCompanyScope(tx, dest);
  const [handover] = await tx
    .insert(accountStatementHandovers)
    .values({
      sourceCompanyId: src,
      destinationCompanyId: dest,
      originalAccountId: accountId,
      successorAccountId: successor.id,
      originalCustomerId: d.customer?.id ?? null,
      successorCustomerId,
      sourceClearingAccountId: d.clearing.sourceAccountId,
      destinationClearingAccountId: d.clearing.destinationAccountId,
      reviewDigest: preview.digest,
      handoverDate: d.handoverDate,
      actorUserId: actor.userId,
      receipt,
    })
    .returning();
  if (pairs.length) {
    await tx
      .insert(accountStatementHandoverVouchers)
      .values(
        pairs.map((pair) => ({ handoverId: handover.id, sourceCompanyId: src, destinationCompanyId: dest, ...pair }))
      );
  }
  const freightEventId =
    d.freight.tradeIds.length || d.freight.legacyPoCount
      ? await recordFreightStatementHandoverTx(tx, {
          handoverId: handover.id,
          data: d,
          successorAccountId: successor.id,
          reviewDigest: preview.digest,
          actorUserId: actor.userId,
          pairs,
        })
      : null;
  await tx.insert(auditLog).values({
    userId: actor.userId,
    username: actor.username,
    companyId: src,
    action: STATEMENT_HANDOVER_ACTION,
    tableName: "ledger_accounts",
    recordId: accountId,
    recordIdentifier: `handover-${handover.id}`,
    changes: {
      handoverId: handover.id,
      originalAccountId: accountId,
      successorAccountId: successor.id,
      successorCustomerId,
      freightEventId,
      reviewDigest: preview.digest,
    },
  });
  const postedIds = pairs.flatMap((pair) => [pair.mirrorVoucherId, pair.reversalVoucherId]);
  const [count] = postedIds.length
    ? await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(vouchers)
        .where(
          sql`${vouchers.id} IN (${sql.join(
            postedIds.map((id) => sql`${id}`),
            sql`,`
          )})`
        )
    : [{ n: 0 }];
  if (Number(count.n) !== postedIds.length)
    throw new AccountMigrationConflict("Not every handover journal was recorded.");
  return { handoverId: handover.id, freightEventId, ...receipt };
}
