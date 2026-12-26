import { factoryJournalAmounts } from "./ledgerVoucher";
import { voidDaybookVoucherTx } from "../../routes/factory/docs-users/daybookVoucherVoid";
import { isProductionBonusVoucher } from "../../middleware/productionBonusVoucherBoundary";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { vouchers } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";
import { requireStandaloneJournal } from "./businessJournalGuard";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import Decimal from "decimal.js";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { createDatabaseVoucherReversalLoader } from "../accounting/databaseVoucherReversalLoader";
import {
  assertExactReversalAllowedTx,
  buildExactVoucherReversal,
  reverseVoucherExactlyTx,
} from "../accounting/voucherReversal";
import { databasePostingDependencies, openPeriodRevision } from "./accountingMutationSupport";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import type { LockedVoucherEntryRow } from "../accounting/voucherReversalTypes";

export const reversalSchema = closedObject({
  voucherId: { type: "integer", minimum: 1, maximum: 2147483647 },
  reversalDate: { type: "string", minLength: 10, maxLength: 10 },
  reason: { type: "string", minLength: 1, maxLength: 200 },
});
const loader = createDatabaseVoucherReversalLoader();
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
export function line(e: LockedVoucherEntryRow) {
  const nonLedgerLine = () =>
    !e.ledgerAccountId ||
    e.customerId ||
    e.supplierId ||
    e.employeeId ||
    e.fixedAssetId ||
    e.bankAccountId ||
    e.factorySupplierId ||
    (e.transactionCurrency && e.transactionCurrency !== "USD");
  if (!e.ledgerAccountId || nonLedgerLine()) reject();
  return {
    accountId: e.ledgerAccountId,
    debit: new Decimal(e.debitAmount ?? 0).toString(),
    credit: new Decimal(e.creditAmount ?? 0).toString(),
  };
}
export async function reversalPlan(db: PoolClient, employeeId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, employeeId);
  const { voucherId, reversalDate, reason } = input as { voucherId: number; reversalDate: string; reason: string };
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(reversalDate) ||
    !reason.trim() ||
    reversalDate > (await companyBusinessDate(companyId, tx))
  )
    reject();
  await openPeriodRevision(tx, companyId, reversalDate);
  const original = await loader.loadOriginalForUpdate({ tx, companyId, voucherId });
  const invalidOriginal = () =>
    !original ||
    original.voucher.sourceModule !== "FACTORY" ||
    original.voucher.voucherType !== "Journal" ||
    original.voucher.optional ||
    original.entries.length > 250;
  if (!original || invalidOriginal()) reject();
  await requireStandaloneJournal(db, voucherId);
  await assertExactReversalAllowedTx(tx, companyId, voucherId);
  const request = {
    companyId,
    originalVoucherId: voucherId,
    reversalVoucherNumber: "REV-" + voucherId,
    reversalDate,
    description: reason,
    actor,
  };
  const reversal = buildExactVoucherReversal({ ...request, original });
  const fx =
    original.voucher.currency === "USD"
      ? null
      : await factoryJournalAmounts(tx, companyId, voucherId, original.entries.length, true);
  const lines = fx?.lines ?? reversal.entries.map(line);
  const ids = [...new Set(lines.map((l) => l.accountId))];
  const eligible = await db.query(
    "select id from ledger_accounts where company_id=$1 and id=any($2::int[]) and active and not is_hidden and deleted_at is null for share",
    [companyId, ids]
  );
  if (eligible.rowCount !== ids.length) reject();
  const summary = {
    originalNumber: original.voucher.voucherNumber ?? null,
    ...journalCurrency(fx),
    total: String(original.voucher.totalAmount),
    lines,
  };
  async function apply() {
    const result = await reverseVoucherExactlyTx(tx, request, loader, databasePostingDependencies);
    if (result.replayed) reject();
    const id = Number((result.voucher as { id: number }).id);
    const saved = await loader.loadOriginalForUpdate({ tx, companyId, voucherId: id });
    if (
      !saved?.isReversal ||
      saved.voucher.sourceModule !== "FACTORY" ||
      saved.voucher.voucherNumber !== request.reversalVoucherNumber ||
      saved.voucher.currency !== summary.currency ||
      saved.entries.length !== lines.length
    )
      reject();
    const actual = fx
      ? await factoryJournalAmounts(tx, companyId, id, saved.entries.length, false)
      : saved.entries.map(line);
    if (JSON.stringify(actual) !== JSON.stringify(fx ?? lines)) reject();
    return "factory-reversal-" + companyId + "-" + id;
  }
  return { summary, revision: JSON.stringify(original), apply };
}

export async function voidJournalPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, u);
  const { voucherId } = input as { voucherId: number };
  const today = await companyBusinessDate(companyId, tx);
  const checked = await reversalPlan(db, u, companyId, { voucherId, reversalDate: today, reason: "Daybook void" });
  const scope = and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId), isNull(vouchers.deletedAt));
  const [voucher] = await tx.select().from(vouchers).where(scope).for("update");
  if (
    !voucher ||
    voucherMutationBlockReason(voucher) ||
    /^(PAYMENT|RECEIPT)-/.test(voucher.voucherNumber || "") ||
    (await isProductionBonusVoucher(voucherId, tx))
  )
    reject();
  await openPeriodRevision(tx, companyId, voucher.voucherDate);
  if (voucher.effectiveDate) await openPeriodRevision(tx, companyId, voucher.effectiveDate);
  if (
    (
      await db.query(
        "select id from factory_daybook_entries where company_id=$1 and reference_table='vouchers' and reference_id=$2 for update",
        [companyId, voucherId]
      )
    ).rowCount
  )
    reject();
  return {
    summary: { ...checked.summary, today, voucherId },
    revision: JSON.stringify([checked.revision, voucher, today]),
    async apply() {
      if (await voidDaybookVoucherTx(tx, { actor, companyId, voucherId, voucher, today, daybookEntryId: null }))
        reject();
      if ((await tx.select().from(vouchers).where(scope)).length) reject();
      return "daybook-void-" + companyId + "-" + voucherId;
    },
  };
}

function journalCurrency(fx: Awaited<ReturnType<typeof factoryJournalAmounts>> | null) {
  if (!fx) return { currency: "USD" };
  return { currency: fx.currency, exchangeRate: fx.exchangeRate, nativeTotal: fx.nativeTotal, baseTotal: fx.baseTotal };
}
