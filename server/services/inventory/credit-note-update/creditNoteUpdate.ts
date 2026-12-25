/**
 * One edit of a Credit or Debit Note on the caller's transaction: the one way
 * the live route (PATCH /api/credit-notes/:id) and the replay of an edit made
 * offline on a PC (server/edge/creditNoteEditApply.ts) change one. The
 * old lines move back exactly their value, the new ones are posted with the
 * stock movements, revaluation, variance, reversal residual, rounding and the
 * audit snapshot, in the correction policy's open period. Refusals keep the
 * live route's statuses and bodies (CreditNoteRefusal).
 */
import { and, eq } from "drizzle-orm";
import { creditNoteItems, locations } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import {
  addInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { getOrCreateInventoryControlAccount } from "../../accounting/inventoryControlAccount";
import { storage } from "../../../storage";
import { buildItemLevelChanges } from "../../../routes/helpers/_helpers";
import { applyNoteLineInventoryTx, type NoteType } from "../creditNoteInventory";
import { noteClosingEntriesTx, noteInventoryEntry, type NoteEntry } from "../shared/creditNoteEntries";
import { replaceVoucherEntriesTx } from "../../accounting/replaceVoucherEntriesTx";
import { inventoryLedgerNetTx, postReversalResidualTx, sumDecimals } from "../value-exact-reversal/valueExactReversal";
import { recordVoucherEditAuditTx } from "../../accounting/voucherCorrection";
import type { EditVersionCheck } from "../../accounting/voucher/assertEditVersion";
import { rebalanceVoucherRoundingTx } from "../../accounting/engineRounding";
import { type CreditNoteItemInput } from "../../../routes/credit-note/getOrCreateSalesReturnsAccount";
import { prepareCreditNoteUpdate } from "./prepareCreditNoteUpdate";
export { CreditNoteRefusal } from "./prepareCreditNoteUpdate";

export interface CreditNoteEditContext {
  actor: { userId: string; username: string };
  /** Given by the live route only: the replay of an offline edit has its own before-digest. */
  versionCheck?: EditVersionCheck;
}

/** Returns the note's type ("Credit Note" / "Debit Note"). */
export async function updateCreditNoteTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  input: unknown,
  { actor, versionCheck }: CreditNoteEditContext
): Promise<string> {
  const creditNoteUpdate = await prepareCreditNoteUpdate(input, tx, voucherId, companyId, versionCheck);
  const {
    voucherDate,
    cashAccountId,
    items,
    voucher,
    noteType,
    oldItems,
    editContext,
    ledgerBefore,
    subLedgerDeltas,
    totalRefundAmount,
    totalInventoryValue,
  } = creditNoteUpdate;

  const entries: NoteEntry[] = [creditNoteUpdate.cashEntry];
  const inventoryAccount = await getOrCreateInventoryControlAccount(tx, companyId);
  let documentValue = toInventoryDecimal(0);
  let subLedgerValue = toInventoryDecimal(0);

  for (const item of items) {
    const { stockItemId, locationId, quantity, refundRate: itemRefundRate, inventoryCost: itemInventoryCost } = item;
    const qty = toInventoryDecimal(quantity);
    const refundRateVal = toInventoryDecimal(itemRefundRate);
    const inventoryCostVal = toInventoryDecimal(itemInventoryCost);
    const inventoryValue = multiplyInventoryValues(qty, inventoryCostVal);

    const [location] = await tx
      .select()
      .from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.companyId, companyId)));
    if (!location) throw new Error(`Location ${locationId} not found`);

    const moved = await applyNoteLineInventoryTx(tx, {
      companyId,
      noteType: noteType as NoteType,
      voucherId,
      locationId,
      stockItemId,
      quantity: qty,
      inventoryCost: inventoryCostVal,
    });
    subLedgerValue = subLedgerValue.plus(moved.valueMoved);
    subLedgerDeltas.push(moved.delta);
    documentValue = addInventoryValues(documentValue, inventoryValue);

    entries.push(noteInventoryEntry(noteType as string, inventoryAccount.id, moved.valueMoved));

    await tx.insert(creditNoteItems).values({
      voucherId,
      stockItemId,
      locationId,
      quantity: inventoryQuantity(qty),
      rate: inventoryUnitCost(refundRateVal),
      inventoryCost: inventoryUnitCost(inventoryCostVal),
      totalValue: inventoryMoney(multiplyInventoryValues(qty, refundRateVal)),
      valueMoved: inventoryMoney(moved.valueMoved),
    });
  }
  entries.push(
    ...(await noteClosingEntriesTx(tx, {
      companyId,
      noteType: noteType as NoteType,
      documentValue,
      subLedgerValue,
      variance: subtractInventoryValues(totalRefundAmount, totalInventoryValue),
    }))
  );
  // The posting engine's entry writer rewrites the note's lines: unchanged
  // lines keep their rows, the rest are replaced.
  await replaceVoucherEntriesTx(tx, voucherId, entries);

  // The ledger must move with the sub-ledger: an old line that could not
  // move back its whole value (the stock was sold since) is posted as a
  // reversal difference.
  await postReversalResidualTx(tx, {
    companyId,
    sourceType: "credit-note-edit",
    sourceId: `${voucherId}:${Date.now().toString(36)}`,
    reference: voucher.voucherNumber,
    subLedgerDelta: sumDecimals(subLedgerDeltas),
    ledgerDelta: (await inventoryLedgerNetTx(tx, companyId, [voucherId])).minus(ledgerBefore),
    actor,
  });

  // Phase 22 A (D3): the rounding remainder of an engine voucher's new lines.
  await rebalanceVoucherRoundingTx(tx, { companyId, voucherId });
  // Wave 16 (B): audited in the editing transaction.
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  if (voucherDate && voucher.voucherDate !== voucherDate) changes.date = { old: voucher.voucherDate, new: voucherDate };
  if (cashAccountId !== undefined) changes.cashAccount = { old: oldItems[0]?.voucherId ?? null, new: cashAccountId };
  const resolveName = async (id: number) => (await storage.getStockItemById(id))?.name ?? `Item #${id}`;
  const itemDiff = items?.length
    ? await buildItemLevelChanges(
        oldItems.map((it) => ({
          stockItemId: it.stockItemId,
          quantity: it.quantity,
          rate: it.rate,
          totalValue: it.totalValue,
        })),
        (items as CreditNoteItemInput[]).map((it) => ({
          stockItemId: Number(it.stockItemId),
          quantity: String(it.quantity ?? ""),
          rate: String(it.refundRate ?? it.rate ?? ""),
          totalValue: inventoryMoney(
            multiplyInventoryValues(
              it.quantity as string | number | null | undefined,
              (it.refundRate ?? it.rate) as string | number | null | undefined
            )
          ),
        })),
        resolveName
      )
    : {};
  // Phase 22 (B): one row — the correction policy's full before/after
  // snapshot with the readable note changes.
  await recordVoucherEditAuditTx(tx, {
    voucherId,
    before: editContext.before,
    actor: { userId: actor.userId, username: actor.username, companyId },
    reason: `${noteType} edit`,
    extra: { ...changes, ...itemDiff },
  });
  return noteType as string;
}
