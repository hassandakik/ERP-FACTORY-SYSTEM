import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { toMoney } from "../../../lib/money";
import { writeOrdinarySackStockTx } from "../ordinarySackStockTx";
import { lockSackPosCompanyTx } from "../retailSackPosStockTx";
import { trackRetailStockValueTx, type RetailStockValueTracker } from "../retailInventoryJournal";
import { addMovement, lockInventoryRow, nextAverageCost, setInventoryQuantity } from "../retailStockLedger";
import { ensureRetailVariant } from "../retail-sale/retailSaleService";
import { nextRetailTransferQuantities } from "../retailStockMath";
import type { RetailTransferActor, RetailTransferLine } from "./retailTransferDocuments";

type StockRow = Awaited<ReturnType<typeof lockInventoryRow>>;
type Transfer = {
  companyId: number;
  opId: number;
  from: number;
  to: number;
  revision: number;
  actor: RetailTransferActor;
  canSellNegativeStock: boolean;
};
function updatedQuantities(source: StockRow, destination: StockRow, line: RetailTransferLine, allowNegative: boolean) {
  const qty = Math.abs(line.quantity);
  let after: ReturnType<typeof nextRetailTransferQuantities>;
  try {
    after = nextRetailTransferQuantities(source.quantity, destination.quantity, qty, allowNegative);
  } catch {
    throw new HttpError(
      409,
      "Insufficient stock to correct transfer. Variant " + line.variantId + " has " + source.quantity + " available."
    );
  }
  if (line.quantity < 0 && (source.quantity < qty || destination.quantity < 0))
    throw new HttpError(409, "The receiving stock is no longer available for a complete reversal");
  return after;
}
function costAfterTransfer(
  source: StockRow,
  destination: StockRow,
  qty: number,
  after: ReturnType<typeof nextRetailTransferQuantities>
) {
  // Include zero-cost pieces already held at the destination when blending the unit cost.
  if (destination.quantity >= 0 && after.destinationAfter > 0)
    return toMoney(destination.quantity)
      .times(destination.averageCost)
      .plus(toMoney(qty).times(source.averageCost))
      .div(after.destinationAfter)
      .toDecimalPlaces(6)
      .toNumber();
  return nextAverageCost(destination.quantity, destination.averageCost, qty, source.averageCost);
}
type MovementEvidence = {
  giver: number;
  receiver: number;
  qty: number;
  source: StockRow;
  destination: StockRow;
  after: ReturnType<typeof nextRetailTransferQuantities>;
  tracked: Awaited<ReturnType<typeof writeOrdinarySackStockTx>>;
};
async function recordTransferMovements(
  tx: DbTransaction,
  transfer: Transfer,
  line: RetailTransferLine,
  evidence: MovementEvidence
) {
  const { companyId, opId, revision, actor } = transfer;
  const { giver, receiver, qty, source, destination, after, tracked } = evidence;
  const key = "retail-transfer:" + opId + ":" + revision + ":" + line.variantId;
  const shared = {
    companyId,
    variantId: line.variantId,
    referenceType: "retail_transfer",
    referenceId: opId,
    createdBy: actor.userId,
  };
  const metadata = {
    revision,
    sourceUnitCost: String(source.averageCost),
    ...(tracked ? { sackStock: tracked.allocation } : {}),
  };
  await addMovement(tx, {
    ...shared,
    locationId: giver,
    movementType: "transfer_out",
    quantityDelta: -qty,
    before: source.quantity,
    after: after.sourceAfter,
    eventKey: key + ":out",
    metadata: { ...metadata, toLocationId: receiver },
  });
  await addMovement(tx, {
    ...shared,
    locationId: receiver,
    movementType: "transfer_in",
    quantityDelta: qty,
    before: destination.quantity,
    after: after.destinationAfter,
    eventKey: key + ":in",
    metadata: { ...metadata, fromLocationId: giver },
  });
}
async function moveTransferLine(
  tx: DbTransaction,
  transfer: Transfer,
  line: RetailTransferLine,
  tracker: RetailStockValueTracker
) {
  const { companyId, opId, from, to, revision, actor, canSellNegativeStock } = transfer;
  const forward = line.quantity > 0;
  const giver = forward ? from : to;
  const receiver = forward ? to : from;
  const qty = Math.abs(line.quantity);
  const source = await lockInventoryRow(tx, companyId, line.variantId, giver);
  const destination = await lockInventoryRow(tx, companyId, line.variantId, receiver);
  const after = updatedQuantities(source, destination, line, canSellNegativeStock);
  const tracked = await writeOrdinarySackStockTx(tx, {
    companyId,
    variantId: line.variantId,
    locationId: giver,
    actor,
    eventKey: "transfer:" + opId + ":" + revision + ":" + line.variantId,
    tracker,
    kind: "transfer",
    quantity: qty,
    destination: receiver,
    documentId: opId,
    revision,
    reverse: !forward,
  });
  if (!tracked) await setInventoryQuantity(tx, companyId, line.variantId, giver, after.sourceAfter);
  if (!tracked)
    await setInventoryQuantity(
      tx,
      companyId,
      line.variantId,
      receiver,
      after.destinationAfter,
      costAfterTransfer(source, destination, qty, after)
    );
  await recordTransferMovements(tx, transfer, line, { giver, receiver, qty, source, destination, after, tracked });
  return {
    sourceQuantity: forward ? after.sourceAfter : after.destinationAfter,
    destinationQuantity: forward ? after.destinationAfter : after.sourceAfter,
  };
}
/** Apply only the net quantity change. For a reduction the original destination
 * gives back units at its actual carrying cost; for an increase the source
 * supplies more units at its carrying cost. No unrelated inventory is reset. */
export async function moveRetailTransferDeltasTx(tx: DbTransaction, transfer: Transfer, deltas: RetailTransferLine[]) {
  const { companyId, opId, revision, actor, from, to } = transfer;
  await lockSackPosCompanyTx(tx, companyId);
  const changed = deltas.filter((line) => line.quantity !== 0).sort((a, b) => a.variantId - b.variantId);
  for (const line of changed) if (line.quantity > 0) await ensureRetailVariant(tx, companyId, line.variantId);
  const keys = changed.flatMap((line) =>
    [from, to]
      .sort((a, b) => a - b)
      .map((locationId) => ({
        variantId: line.variantId,
        locationId,
      }))
  );
  for (const key of keys) await lockInventoryRow(tx, companyId, key.variantId, key.locationId);
  const tracker = await trackRetailStockValueTx(tx, companyId, keys);
  let balances = { sourceQuantity: 0, destinationQuantity: 0 };
  for (const line of changed) balances = await moveTransferLine(tx, transfer, line, tracker);
  const voucherId = changed.length
    ? await tracker.post({
        kind: "transfer",
        sourceId: revision ? opId + "-revision-" + revision : opId,
        description: "Retail stock transfer #" + opId + (revision ? " correction " + revision : ""),
        actor,
      })
    : null;
  return { ...balances, voucherId };
}
