// Extracted from ./retailInventoryJournal.ts
import { sql } from "drizzle-orm";
import { retailInventoryOpenings } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { writeAuditEvent } from "../audit";
import { postRetailJournalTx, type RetailJournalActor } from "./retail-sack-custody/retailLedgerPosting";
import {
  RetailInventoryOpeningRefusal,
  planRetailInventoryOpeningTx,
  retailInventoryOpeningVoucherNumber,
} from "./planRetailInventoryOpeningTx";
import { lockCompany } from "../../lib/companyLocks";

/**
 * Applies the reviewed plan in one transaction: the Retail stock rows are
 * share-locked (no stock write can interleave), the plan is recomputed and
 * must match `planHash`, the opening journal is posted (none when the amount
 * is zero), the opening row and its audit are written.
 */
export async function applyRetailInventoryOpening(
  companyId: number,
  input: { openingDate: string; planHash: string; actor: RetailJournalActor }
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE retail_variant_inventory IN SHARE MODE`);
    await lockCompany(tx, "retailInventoryOpening", companyId);
    const plan = await planRetailInventoryOpeningTx(tx, companyId, input.openingDate);
    if (plan.blockers.length) throw new RetailInventoryOpeningRefusal(plan.blockers[0]);
    if (plan.planHash !== input.planHash)
      throw new RetailInventoryOpeningRefusal("RETAIL_INVENTORY_OPENING_PLAN_CHANGED");
    return writeRetailInventoryOpeningPlanTx(tx, plan, input.actor);
  });
}

/** Persist a validated, locked opening plan and its audit in the caller's transaction. */
export async function writeRetailInventoryOpeningPlanTx(
  tx: DbTransaction,
  plan: Awaited<ReturnType<typeof planRetailInventoryOpeningTx>>,
  actor: RetailJournalActor
) {
  if (plan.blockers.length) throw new RetailInventoryOpeningRefusal(plan.blockers[0]);
  const { companyId } = plan;
  const amount = toMoney(plan.amount);
  const voucherId = await postRetailJournalTx(tx, {
    companyId,
    voucherNumber: retailInventoryOpeningVoucherNumber(companyId),
    sourceType: "retail-inventory-opening",
    sourceId: String(companyId),
    description: `Retail inventory opening at ${plan.openingDate}: stock ${plan.subLedgerValue}, ledger ${plan.ledgerBalance}`,
    voucherDate: plan.openingDate,
    lines: [
      { ledgerAccountId: plan.inventoryAccountId, amount, narration: "Retail stock sub-ledger value at the opening" },
      { ledgerAccountId: plan.equityAccountId, amount: amount.negated(), narration: "Retail inventory opening" },
    ],
    actor,
    reason: "Retail inventory opening",
  });
  const [opening] = await tx
    .insert(retailInventoryOpenings)
    .values({
      companyId,
      openingDate: plan.openingDate,
      voucherId,
      subLedgerValue: plan.subLedgerValue,
      ledgerBalanceBefore: plan.ledgerBalance,
      amount: plan.amount,
      planHash: plan.planHash,
      appliedBy: actor.userId,
    })
    .returning();
  await writeAuditEvent(
    {
      userId: actor.userId,
      username: actor.username ?? actor.userId,
      companyId,
      action: "create",
      tableName: "retail_inventory_openings",
      recordId: opening.id,
      recordIdentifier: `Retail inventory opening ${plan.openingDate}`,
      changes: {
        openingDate: { new: plan.openingDate },
        subLedgerValue: { new: plan.subLedgerValue },
        ledgerBalanceBefore: { new: plan.ledgerBalance },
        amount: { new: plan.amount },
        voucherId: { new: voucherId },
        planHash: { new: plan.planHash },
      },
    },
    tx
  );
  return { ...plan, blockers: [], applied: true, voucherId, alreadyApplied: null };
}
