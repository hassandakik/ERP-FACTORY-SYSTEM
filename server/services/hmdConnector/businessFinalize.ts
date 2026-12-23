import { and, eq, isNull } from "drizzle-orm";
import { voucherEntries, vouchers } from "@shared/schema";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import Decimal from "decimal.js";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { assertStoredVoucherLinesValidTx } from "../accounting/voucher/voucherEntryReplacement";
import { openPeriodRevision } from "./accountingMutationSupport";
import { writeAuditEvent } from "../audit";
import { line } from "./businessReverse";

export const finalizeSchema = closedObject({ voucherId: { type: "integer", minimum: 1, maximum: 2147483647 } });
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
export async function finalizePlan(
  db: PoolClient,
  employeeId: string,
  companyId: number,
  resource: string,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, employeeId);
  const { voucherId } = input as { voucherId: number };
  const current = and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId), isNull(vouchers.deletedAt));
  const [v] = await tx.select().from(vouchers).where(current).for("update");
  const module = resource.startsWith("factory.") ? "FACTORY" : "ERP";
  if (
    !v ||
    !v.optional ||
    v.voucherType !== "Journal" ||
    v.currency !== "USD" ||
    v.sourceModule !== module ||
    v.reversalOfVoucherId ||
    v.shiftId ||
    v.clientSaleId ||
    isPhase9LanPrimary() ||
    voucherMutationBlockReason(v)
  )
    reject();
  await openPeriodRevision(tx, companyId, v.voucherDate);
  if (v.effectiveDate && v.effectiveDate !== v.voucherDate) await openPeriodRevision(tx, companyId, v.effectiveDate);
  const read = () =>
    tx
      .select()
      .from(voucherEntries)
      .where(eq(voucherEntries.voucherId, voucherId))
      .orderBy(voucherEntries.id)
      .limit(21)
      .for("update");
  const entries = await read();
  if (entries.length < 2 || entries.length > 20 || entries.some((e) => e.companyId !== companyId)) reject();
  await assertStoredVoucherLinesValidTx(tx, { ...v, optional: false });
  const lines = entries.map(line);
  const amount = lines.reduce((sum, l) => sum.plus(l.debit), new Decimal(0));
  if (!amount.isPositive() || !amount.equals(v.totalAmount)) reject();
  const ids = [...new Set(lines.map((l) => l.accountId))];
  const eligible = await db.query(
    "select id from ledger_accounts where company_id=$1 and id=any($2::int[]) and active and not is_hidden and deleted_at is null for share",
    [companyId, ids]
  );
  if (eligible.rowCount !== ids.length) reject();
  const summary = {
    number: v.voucherNumber,
    date: v.voucherDate,
    effectiveDate: v.effectiveDate,
    currency: v.currency,
    total: v.totalAmount,
    lines,
  };
  async function apply() {
    const [saved] = await tx
      .update(vouchers)
      .set({ optional: false })
      .where(and(current, eq(vouchers.optional, true)))
      .returning();
    if (!saved || saved.optional || JSON.stringify(await read()) !== JSON.stringify(entries)) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "vouchers",
        recordId: voucherId,
        recordIdentifier: saved.voucherNumber,
        changes: { optional: { old: true, new: false } },
      },
      tx
    );
    return "finalize-" + companyId + "-" + voucherId;
  }
  return { summary, revision: JSON.stringify([v, entries]), apply };
}
