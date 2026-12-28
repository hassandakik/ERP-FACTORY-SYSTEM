import { and, eq, inArray, isNull } from "drizzle-orm";
import { containerCharges, intercompanySharedChargeAllocations, stockItems } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { defined } from "@shared/defined";
import { cents, exactNonnegativeRate, exactPositiveQuantity } from "./payment-core/tradeRevisionMath";
import { validatedTradeLines } from "./linkedTradeLines";
import { isNettedIntercompanyTradeTx, rejectEdit, type TradeData, type EditIdentity } from "./tradeSyncLoadTradeTx";
import type { LinkedArticleAdditionInput } from "./appendLinkedTradeArticle";
/** Preserve all original rows. A supplier correction is separate from ordinary line repricing. */
export function assertAdditionScope(data: TradeData, input: LinkedArticleAdditionInput) {
  if (data.originKind !== "excel" || data.source.length !== 1 || data.physical.deletedAt)
    rejectEdit("Article addition requires an active single-PO Excel import.", "IC_ADD_UNSUPPORTED");
  assertUnchangedOriginalRows(data, input);
  const { addition } = input;
  if (
    !addition.confirmedSupplierCorrection ||
    addition.documentReference.trim().length < 5 ||
    input.reason.trim().length < 8
  )
    rejectEdit("Confirm the actual corrected supplier invoice.", "IC_ADD_EVIDENCE");
}

function assertUnchangedOriginalRows(data: TradeData, input: LinkedArticleAdditionInput) {
  const lookup = validatedTradeLines(data, input);
  for (const edited of input.lines) {
    const { a } = lookup(edited);
    if (
      edited.replacementStockItemId !== undefined ||
      edited.itemName !== a.itemName ||
      !exactPositiveQuantity(edited.quantity).eq(a.quantity) ||
      !exactNonnegativeRate(edited.rate).eq(a.rate)
    )
      rejectEdit("Keep existing linked rows unchanged when adding an article.", "IC_ADD_EXISTING_LINE");
  }
}

export async function resolveAdditionPair(tx: DbTransaction, data: TradeData, actor: EditIdentity, selectedId: number) {
  const companies = [data.trade.sourceCompanyId, data.trade.destinationCompanyId];
  const [selected] = await tx
    .select()
    .from(stockItems)
    .where(
      and(
        eq(stockItems.companyId, actor.initiatingCompanyId),
        eq(stockItems.id, selectedId),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt)
      )
    )
    .for("share");
  if (!selected || !selected.code.trim() || !selected.name.trim() || !selected.uom.trim())
    rejectEdit("Choose an active article in your current company.", "IC_ADD_PRODUCT");
  const candidates = await tx
    .select()
    .from(stockItems)
    .where(
      and(
        inArray(stockItems.companyId, companies),
        eq(stockItems.code, selected.code),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt)
      )
    )
    .orderBy(stockItems.id)
    .for("share");
  const { source, destination } = requireMatchingPair(candidates, companies);
  if (
    data.source.some((g) => g.lines.some((l) => l.stockItemId === source.id)) ||
    data.destination.lines.some((l) => l.stockItemId === destination.id)
  )
    rejectEdit("This article already exists on the order. Edit its quantity instead.", "IC_ADD_DUPLICATE_ARTICLE");
  return { sourceId: source.id, destinationId: destination.id, itemName: source.name };
}

type StockProduct = typeof stockItems.$inferSelect;
function requireMatchingPair(candidates: StockProduct[], companies: number[]) {
  const source = candidates.find((row) => row.companyId === companies[0]);
  const destination = candidates.find((row) => row.companyId === companies[1]);
  if (
    candidates.length !== 2 ||
    !source ||
    !destination ||
    source.name !== destination.name ||
    source.uom.trim().toLowerCase() !== destination.uom.trim().toLowerCase()
  )
    rejectEdit("The article needs one active matching code, name and unit in each company.", "IC_ADD_PRODUCT_PAIR");
  return { source, destination };
}

export async function prepareDocumentCharge(tx: DbTransaction, data: TradeData, value: string) {
  const original = defined(data.source[0], "original source PO").po;
  const next = exactNonnegativeRate(value);
  const previous = cents(original.documentCharges ?? "0");
  if (!previous.eq(cents(data.destination.po.documentCharges ?? "0")))
    rejectEdit("Document charges differ across the paired orders.", "IC_ADD_CHARGE");
  const delta = next.minus(previous);
  if (delta.isZero()) return { delta, next, existing: null };
  // Do not change shared carrier invoices or their allocations through a supplier correction.
  if (!(await isNettedIntercompanyTradeTx(tx, data.trade.id)))
    rejectEdit("Older accounting requires a reviewed standalone charge correction.", "IC_ADD_CHARGE");
  const shared = await tx
    .select({ id: intercompanySharedChargeAllocations.id })
    .from(intercompanySharedChargeAllocations)
    .where(eq(intercompanySharedChargeAllocations.tradeId, data.trade.id));
  if (shared.length) rejectEdit("Shared invoice charges require their own correction workflow.", "IC_ADD_CHARGE");
  const existing = await loadOriginalDocumentCharge(tx, data, previous);
  return { delta, next, existing };
}
async function loadOriginalDocumentCharge(tx: DbTransaction, data: TradeData, previous: ReturnType<typeof cents>) {
  const charges = await tx
    .select()
    .from(containerCharges)
    .where(and(eq(containerCharges.containerId, data.physical.id), eq(containerCharges.chargeType, "Document Charges")))
    .for("update");
  if (
    charges.length > 1 ||
    (!previous.isZero() && !charges[0]) ||
    (charges[0] && !cents(charges[0].amount).eq(previous))
  )
    rejectEdit("Original document charge evidence does not reconcile.", "IC_ADD_CHARGE");
  return charges[0]?.id ?? null;
}
