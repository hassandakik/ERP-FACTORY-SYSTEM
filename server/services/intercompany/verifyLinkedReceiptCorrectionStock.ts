import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";

type StockImage = { quantity: string; totalValue: string; costMemory: string };
type VerifiedEvidence = ReturnType<typeof linkedReceiptStockEvidence>;

type LockedStockRow = {
  stockItemId: number;
  receiptMovementId: number;
  latestMovementId: number;
  current: StockImage | null;
  quantity: string;
  value: string;
  downstream: boolean;
  canonical: {
    id: number;
    companyId: number;
    locationId: number;
    stockItemId: number;
    sourceId: string;
    kind: string;
    sourceType: string;
    postingDate: string;
    quantity: string;
    value: string;
  };
};

const sameImage = (left: StockImage | null, right: StockImage) =>
  left?.quantity === right.quantity && left.totalValue === right.totalValue && left.costMemory === right.costMemory;

type CorrectionStockInput = {
  companyId: number;
  receiptId: number;
  tradeId: number;
  locationId: number;
  postingDate: string;
  evidenceVersion: string | null;
  evidence: unknown;
  rows: readonly LockedStockRow[];
};

function matchesCanonicalReceipt(input: CorrectionStockInput, row: LockedStockRow) {
  const movement = row.canonical;
  return (
    movement.id === row.receiptMovementId &&
    movement.companyId === input.companyId &&
    movement.locationId === input.locationId &&
    movement.stockItemId === row.stockItemId &&
    movement.sourceId === String(input.tradeId) &&
    movement.kind === "receipt" &&
    movement.sourceType === "intercompany-destination-receipt" &&
    movement.postingDate === input.postingDate
  );
}

function verifyArchivedImage(input: CorrectionStockInput, row: LockedStockRow, archived: VerifiedEvidence) {
  const movement = row.canonical;
  const rebuilt = linkedReceiptStockEvidence({
    companyId: input.companyId,
    receiptId: input.receiptId,
    locationId: input.locationId,
    stockItemId: row.stockItemId,
    movementId: movement.id,
    receivedQuantity: row.quantity,
    receivedValue: row.value,
    image: { existedBefore: archived.existedBefore, before: archived.before, after: archived.after },
  });
  if (
    rebuilt.digest !== archived.digest ||
    archived.companyId !== input.companyId ||
    archived.receiptId !== input.receiptId ||
    archived.locationId !== input.locationId ||
    archived.movementId !== movement.id ||
    archived.receivedQuantity !== row.quantity ||
    archived.receivedValue !== row.value
  ) {
    throw new Error("Archived linked stock evidence does not match the receipt");
  }
  return rebuilt;
}

/**
 * Check the archived v1 evidence against independently loaded receipt items,
 * canonical movement records and current inventory. The caller must load those
 * records server-side under the transaction's inventory locks, not from a request.
 * This proof is not write authority and does not cover shortage settlement.
 */
export function verifyLinkedReceiptCorrectionStock(input: CorrectionStockInput) {
  if (
    input.evidenceVersion !== "linked-receipt-stock-v1" ||
    !Array.isArray(input.evidence) ||
    !input.rows.length ||
    input.rows.length !== input.evidence.length
  ) {
    throw new Error("Missing or unsupported linked receipt stock evidence");
  }
  const byItem = new Map<number, VerifiedEvidence>();
  for (const raw of input.evidence) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("Invalid linked receipt stock evidence");
    }
    const row = raw as VerifiedEvidence;
    if (
      typeof row.existedBefore !== "boolean" ||
      !row.before ||
      !row.after ||
      typeof row.digest !== "string" ||
      "settlement" in row ||
      byItem.has(row.stockItemId)
    ) {
      throw new Error("Invalid or duplicated linked receipt stock evidence");
    }
    byItem.set(row.stockItemId, row);
  }

  const seenMovements = new Set<number>();
  return input.rows.map((row) => {
    const archived = byItem.get(row.stockItemId);
    byItem.delete(row.stockItemId);
    const movement = row.canonical;
    if (
      !archived ||
      seenMovements.has(row.receiptMovementId) ||
      row.downstream !== false ||
      row.latestMovementId !== row.receiptMovementId ||
      !matchesCanonicalReceipt(input, row) ||
      movement.quantity !== row.quantity ||
      movement.value !== row.value ||
      !sameImage(row.current, archived.after)
    ) {
      throw new Error("Linked receipt inventory changed or its original movement cannot be verified");
    }
    seenMovements.add(movement.id);
    const rebuilt = verifyArchivedImage(input, row, archived);
    return {
      stockItemId: row.stockItemId,
      movementId: movement.id,
      quantity: row.quantity,
      value: row.value,
      before: rebuilt.before,
      after: rebuilt.after,
      existedBefore: rebuilt.existedBefore,
    };
  });
}
