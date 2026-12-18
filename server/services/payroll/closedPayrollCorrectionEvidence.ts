import { and, eq, sql, isNull } from "drizzle-orm";
import { erpPayrollRuns, erpPayrollRunItems, vouchers, voucherEntries, ledgerAccounts } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { toMoney, sumMoney } from "../../lib/money";
import type { ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { sourceRefuse } from "../accounting/managementSourceRevisions";
import { defined } from "@shared/defined";

/** Original-evidence checks for a closed payroll correction: each helper locks
 * or reads one piece of the paid run and refuses when it cannot be trusted. */
type Item = typeof erpPayrollRunItems.$inferSelect;
type Run = typeof erpPayrollRuns.$inferSelect;
type Voucher = typeof vouchers.$inferSelect;
type Entry = typeof voucherEntries.$inferSelect;
type Money = ReturnType<typeof toMoney>;

export const payrollGroupCode = (name: string | null) =>
  name?.trim()
    ? "SAL_EXP_" +
      name
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "_")
        .substring(0, 25)
    : "SALARY_EXPENSE";

export async function lockPaidClosedRunTx(tx: DbTransaction, companyId: number, runId: number, through: string) {
  const [run] = await tx
    .select()
    .from(erpPayrollRuns)
    .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)))
    .for("update");
  if (!run || run.status !== "PAID" || run.date > through)
    sourceRefuse("Choose a paid payroll run in the closed period.");
  return run;
}

export async function lockOriginalRunItemsTx(tx: DbTransaction, runId: number) {
  const original = await tx
    .select()
    .from(erpPayrollRunItems)
    .where(eq(erpPayrollRunItems.runId, runId))
    .orderBy(erpPayrollRunItems.id)
    .for("update");
  if (
    !original.length ||
    original.some((i) => i.nativeSalaryZmw != null) ||
    new Set(original.map((i) => i.employeeId)).size !== original.length
  )
    sourceRefuse("Original USD payroll item evidence is incomplete.");
  return original;
}

export async function lockOriginalPaymentVoucherTx(tx: DbTransaction, companyId: number, runId: number) {
  const originalVouchers = await tx
    .select()
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        sql`${vouchers.voucherNumber} LIKE ${"SAL-" + runId + "-%"}`
      )
    )
    .for("update");
  if (
    originalVouchers.length !== 1 ||
    originalVouchers[0].currency !== "USD" ||
    originalVouchers[0].voucherType !== "Payment" ||
    originalVouchers[0].reversalOfVoucherId != null
  )
    sourceRefuse("Exactly one original posted USD payroll payment is required.");
  const originalVoucher = originalVouchers[0];
  const reversed = await tx.execute(
    sql`SELECT 1 FROM vouchers WHERE company_id=${companyId} AND reversal_of_voucher_id=${originalVoucher.id} AND deleted_at IS NULL LIMIT 1`
  );
  if (reversed.rows.length) sourceRefuse("Original payroll payment was reversed.");
  return originalVoucher;
}

export async function resolveFundingAccountsTx(
  tx: DbTransaction,
  companyId: number,
  oldAccount: number | null,
  requestedAccount: number | undefined
) {
  const newAccount = requestedAccount ?? oldAccount;
  if (!oldAccount || !newAccount) sourceRefuse("Missing funding account.");
  const [funding] = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, newAccount), isNull(ledgerAccounts.deletedAt))
    );
  if (!funding || !["Cash", "Bank"].includes(funding.accountType))
    sourceRefuse("Select an owned cash or bank ledger account.");
  return { oldAccount, newAccount };
}

export async function readBalancedOriginalEntriesTx(
  tx: DbTransaction,
  companyId: number,
  originalVoucher: Voucher,
  original: Item[],
  run: Run
) {
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, originalVoucher.id)));
  const originalTotal = sumMoney(original.map((i) => i.netPay));
  if (
    !toMoney(originalVoucher.totalAmount).eq(originalTotal) ||
    !sumMoney(
      entries
        .filter((e) => e.ledgerAccountId === run.paymentAccountId)
        .map((e) => toMoney(e.creditAmount).minus(e.debitAmount ?? 0))
    ).eq(originalTotal)
  )
    sourceRefuse("Original payment and payroll rows do not balance.");
  return entries;
}

const hasLinkedParty = (e: Entry) =>
  e.employeeId || e.customerId || e.supplierId || e.factorySupplierId || e.bankAccountId || e.fixedAssetId;

function isUnsupportedOriginalLine(e: Entry, byAccount: Map<number, Money>, run: Run) {
  return (
    !e.ledgerAccountId ||
    hasLinkedParty(e) ||
    (e.transactionCurrency ?? "USD") !== "USD" ||
    (!byAccount.has(e.ledgerAccountId) && e.ledgerAccountId !== run.paymentAccountId)
  );
}

function addToAccount(byAccount: Map<number, Money>, id: number, amount: Money) {
  return byAccount.set(id, (byAccount.get(id) ?? toMoney(0)).plus(amount));
}

/** Resolve each original expense group account and prove the original journal
 * is exactly the payroll rows (expense groups plus the funding account). */
export async function verifyOriginalPayrollJournalTx(
  tx: DbTransaction,
  companyId: number,
  original: Item[],
  entries: Entry[],
  run: Run
) {
  const accountRows = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.companyId, companyId));
  const groupIds = new Map<string, number>();
  for (const i of original) {
    const code = payrollGroupCode(i.groupName);
    const candidates = accountRows.filter((a) => a.code === code && a.accountType === "Expense" && !a.deletedAt);
    if (candidates.length !== 1) sourceRefuse("Original payroll expense group account is unavailable.");
    groupIds.set(code, candidates[0].id);
  }
  const byAccount = new Map<number, Money>();
  for (const i of original)
    addToAccount(
      byAccount,
      defined(groupIds.get(payrollGroupCode(i.groupName)), "payroll group account"),
      toMoney(i.netPay)
    );
  for (const [id, amount] of byAccount) {
    if (
      !sumMoney(
        entries.filter((e) => e.ledgerAccountId === id).map((e) => toMoney(e.debitAmount).minus(e.creditAmount ?? 0))
      ).eq(amount)
    )
      sourceRefuse("Original salary expense group does not match the payroll rows.");
  }
  if (entries.some((e) => isUnsupportedOriginalLine(e, byAccount, run)))
    sourceRefuse("Original payroll journal contains unsupported linked lines.");
  return groupIds;
}

/** Net correction lines: expense-group deltas, then the old funding account
 * refunded and the new funding account charged; zero balances are dropped. */
export function buildPayrollCorrectionLines(p: {
  runId: number;
  groupIds: Map<string, number>;
  old: Item[];
  next: Item[];
  oldAccount: number;
  newAccount: number;
}) {
  const { runId, groupIds, old, next } = p;
  const byAccount = new Map<number, Money>();
  for (let i = 0; i < old.length; i++)
    addToAccount(
      byAccount,
      defined(groupIds.get(payrollGroupCode(old[i].groupName)), "payroll group account"),
      toMoney(next[i].netPay).minus(old[i].netPay)
    );
  const oldTotal = sumMoney(old.map((i) => i.netPay)),
    newTotal = sumMoney(next.map((i) => i.netPay));
  addToAccount(byAccount, p.oldAccount, oldTotal);
  addToAccount(byAccount, p.newAccount, newTotal.negated());
  const lines: ErpVoucherLine[] = [...byAccount]
    .filter(([, n]) => !n.isZero())
    .map(([id, n]) => ({
      ledgerAccountId: id,
      debit: n.gt(0) ? n.toFixed(2) : "0",
      credit: n.lt(0) ? n.abs().toFixed(2) : "0",
      narration: "Correction to payroll run #" + runId,
    }));
  return { lines, oldTotal, newTotal };
}
