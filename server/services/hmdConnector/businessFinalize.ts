import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../accounting/voucherCorrection";
import { deleteVoucherTx } from "../voucher-entries/deleteVoucherTx";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { assertPostingLedgerLeavesTx } from "../accounting/postableLedgerAccountPolicy";
import { requireStandaloneJournal } from "./businessJournalGuard";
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
export const descriptionSchema = closedObject({
  ...finalizeSchema.properties,
  description: { type: "string", minLength: 1, maxLength: 250 },
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function lockOptionalJournal(
  db: PoolClient,
  employeeId: string,
  companyId: number,
  { resource, action }: { resource: string; action: "edit" | "delete" | "finalize" },
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, employeeId);
  const { voucherId, description } = input as { voucherId: number; description?: string };
  const current = and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId), isNull(vouchers.deletedAt));
  const [v] = await tx.select().from(vouchers).where(current).for("update");
  const module = resource.startsWith("factory.") ? "FACTORY" : "ERP";
  const ineligibleJournal = () =>
    !v ||
    !v.optional ||
    v.voucherType !== "Journal" ||
    v.currency !== "USD" ||
    v.sourceModule !== module ||
    v.reversalOfVoucherId ||
    v.shiftId ||
    v.clientSaleId ||
    isPhase9LanPrimary() ||
    voucherMutationBlockReason(v);
  if (ineligibleJournal()) reject();
  return { db, companyId, action, tx, actor, voucherId, description, current, v };
}
async function loadJournalLines({
  db,
  companyId,
  action,
  tx,
  voucherId,
  description,
  v,
  actor,
  current,
}: Awaited<ReturnType<typeof lockOptionalJournal>>) {
  await requireStandaloneJournal(db, voucherId);
  const unchangedDescription = () => action === "edit" && (!description?.trim() || v.description === description);
  if (unchangedDescription()) reject();
  const edit = await assertVoucherEditableTx(tx, voucherId, {
    companyId,
    ...(action === "delete" ? { purpose: "delete" as const } : {}),
  });
  await openPeriodRevision(tx, companyId, v.voucherDate);
  const distinctEffectiveDate = () => v.effectiveDate && v.effectiveDate !== v.voucherDate;
  if (v.effectiveDate && distinctEffectiveDate()) await openPeriodRevision(tx, companyId, v.effectiveDate);
  const read = () =>
    tx
      .select()
      .from(voucherEntries)
      .where(eq(voucherEntries.voucherId, voucherId))
      .orderBy(voucherEntries.id)
      .limit(251)
      .for("update");
  const entries = await read();
  if (entries.length < 2 || entries.length > 250 || entries.some((e) => e.companyId !== companyId)) reject();
  await assertStoredVoucherLinesValidTx(tx, { ...v, optional: false });
  const lines = entries.map(line);
  const amount = lines.reduce((sum, l) => sum.plus(l.debit), new Decimal(0));
  const unbalancedTotal = () => !amount.isPositive() || !amount.equals(v.totalAmount);
  if (unbalancedTotal()) reject();
  const ids = [...new Set(lines.map((l) => l.accountId))];
  const eligible = await db.query(
    "select id from ledger_accounts where company_id=$1 and id=any($2::int[]) and active and not is_hidden and deleted_at is null for share",
    [companyId, ids]
  );
  if (eligible.rowCount !== ids.length) reject();
  await assertPostingLedgerLeavesTx(tx, companyId, ids);
  return { companyId, action, tx, actor, voucherId, description, current, v, edit, read, entries, lines };
}
export async function finalizePlan(
  db: PoolClient,
  employeeId: string,
  companyId: number,
  { resource, action }: { resource: string; action: "edit" | "delete" | "finalize" },
  input: Json
) {
  const optionalJournalState = await lockOptionalJournal(db, employeeId, companyId, { resource, action }, input);
  const journalLinesState = await loadJournalLines(optionalJournalState);
  const { tx, actor, voucherId, description, current, v, edit, read, entries } = journalLinesState;
  const summary = optionalSummary(journalLinesState);
  async function apply() {
    if (action === "delete") {
      await deleteVoucherTx(tx, {
        companyId,
        voucher: v,
        occurredAt: new Date().toISOString(),
        asOfDate: await companyBusinessDate(companyId, tx),
        actor,
        retirementActor: actor,
      });
      const [saved] = await tx
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)));
      if (!saved?.deletedAt || JSON.stringify(await read()) !== JSON.stringify(entries)) reject();
      return "journal-delete-" + companyId + "-" + voucherId;
    }
    if (action === "edit") {
      const [changed] = await tx
        .update(vouchers)
        .set({ description })
        .where(and(current, eq(vouchers.optional, true)))
        .returning();
      if (!changed || changed.description !== description || JSON.stringify(await read()) !== JSON.stringify(entries))
        reject();
      await recordVoucherEditAuditTx(tx, {
        voucherId,
        before: edit.before,
        actor: { ...actor, companyId },
        reason: "Journal description update",
      });
      return "journal-edit-" + companyId + "-" + voucherId;
    }
    const [saved] = await tx
      .update(vouchers)
      .set({ optional: false })
      .where(and(current, eq(vouchers.optional, true)))
      .returning();
    const finalizationMismatch = async () =>
      !saved || saved.optional || JSON.stringify(await read()) !== JSON.stringify(entries);
    if (await finalizationMismatch()) reject();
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

function optionalSummary({ v, lines }: Awaited<ReturnType<typeof loadJournalLines>>) {
  const summary = {
    previousDescription: v.description,
    number: v.voucherNumber,
    date: v.voucherDate,
    effectiveDate: v.effectiveDate,
    currency: v.currency,
    total: v.totalAmount,
    lines,
  };
  return summary;
}
