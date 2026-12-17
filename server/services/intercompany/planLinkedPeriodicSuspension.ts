import { MoneyDecimal } from "../../lib/money";
import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";

type Image = { quantity: string; totalValue: string; costMemory: string };
type Scope = { companyId: number; locationId: number; receiptId: number; tradeId: number; postingDate: string };
type Evidence = ReturnType<typeof linkedReceiptStockEvidence>;
type Row = {
  stockItemId: number;
  movementId: number;
  gross: string;
  quantity: string;
  settlement: { valueDelta: string; cogsVariance: string } | null;
  canonical: {
    companyId: number;
    locationId: number;
    stockItemId: number;
    tradeId: number;
    id: number;
    date: string;
    kind: string;
    sourceType: string;
    quantity: string;
    value: string;
    reversed: boolean;
  };
  current: Image;
};
const quantityFormat = /^-?\d+\.\d{3}$/;
const moneyFormat = /^-?\d+\.\d{2}$/;
const rateFormat = /^\d+\.\d{7}$/;
const integerId = (value: number) => Number.isSafeInteger(value) && value > 0;

/** Pure plan. Callers must load every proof from the locked destination rows.
 * Removing the receipt's measured delta from today's balance does not replay
 * later sales or substitute gross landed value for a settled shortage. */
export function planLinkedPeriodicSuspension(
  input: Scope & {
    basis: string;
    evidenceVersion: string;
    evidence: readonly Evidence[];
    rows: readonly Row[];
  }
) {
  const v2 = input.evidenceVersion === "linked-receipt-stock-v2";
  if (
    input.basis !== "historical-periodic" ||
    (!v2 && input.evidenceVersion !== "linked-receipt-stock-v1") ||
    ![input.companyId, input.locationId, input.receiptId, input.tradeId].every(integerId) ||
    !input.rows.length ||
    input.evidence.length !== input.rows.length
  ) {
    throw new Error("Complete historical-periodic receipt evidence is required");
  }
  const evidence = new Map(input.evidence.map((entry) => [entry.stockItemId, entry]));
  const used = new Set<number>();
  return input.rows.map((row) => {
    const archived = evidence.get(row.stockItemId);
    if (
      !archived ||
      used.has(row.movementId) ||
      !validReceiptAmounts(row) ||
      !matchesMovement(input, row) ||
      !matchesMovementValue(row) ||
      v2 !== Boolean(row.settlement) ||
      v2 !== Boolean(archived.settlement)
    ) {
      throw new Error("Receipt stock identities or movement evidence do not match");
    }
    evidence.delete(row.stockItemId);
    used.add(row.movementId);
    const receivedValue = row.settlement?.valueDelta ?? row.gross;
    const variance = row.settlement?.cogsVariance ?? "0.00";
    const rebuilt = linkedReceiptStockEvidence({
      companyId: input.companyId,
      receiptId: input.receiptId,
      locationId: input.locationId,
      stockItemId: row.stockItemId,
      movementId: row.movementId,
      receivedQuantity: row.quantity,
      receivedValue,
      ...(v2 ? { settlement: { grossValue: row.gross, cogsVariance: variance } } : {}),
      image: { existedBefore: archived.existedBefore, before: archived.before, after: archived.after },
    });
    verifyCurrentBalance(rebuilt, archived, row.current);
    return calculateSuspension(row, receivedValue, variance, rebuilt);
  });
}

function validReceiptAmounts(row: Row) {
  return (
    quantityFormat.test(row.quantity) &&
    moneyFormat.test(row.gross) &&
    new MoneyDecimal(row.quantity).gt(0) &&
    new MoneyDecimal(row.gross).gt(0)
  );
}

function matchesMovement(input: Scope, row: Row) {
  const m = row.canonical;
  return (
    m.companyId === input.companyId &&
    m.locationId === input.locationId &&
    m.stockItemId === row.stockItemId &&
    m.tradeId === input.tradeId &&
    m.id === row.movementId &&
    m.date === input.postingDate &&
    m.kind === "receipt" &&
    m.sourceType === "intercompany-destination-receipt" &&
    m.reversed === false
  );
}

function matchesMovementValue(row: Row) {
  const m = row.canonical;
  return /^\d+\.\d{6}$/.test(m.quantity) && new MoneyDecimal(m.quantity).eq(row.quantity) && m.value === row.gross;
}

function verifyCurrentBalance(rebuilt: Evidence, archived: Evidence, current: Image) {
  if (
    rebuilt.digest !== archived.digest ||
    rebuilt.receivedValue !== archived.receivedValue ||
    rebuilt.receivedQuantity !== archived.receivedQuantity ||
    !quantityFormat.test(current.quantity) ||
    !moneyFormat.test(current.totalValue) ||
    !rateFormat.test(current.costMemory)
  ) {
    throw new Error("The retained receipt or current balance could not be verified");
  }
}

function calculateSuspension(row: Row, receivedValue: string, variance: string, rebuilt: Evidence) {
  const currentQty = new MoneyDecimal(row.current.quantity);
  const qty = currentQty.minus(row.quantity);
  const value = new MoneyDecimal(row.current.totalValue).minus(receivedValue);
  verifyResultingBalance(qty, value);
  const unchangedSinceReceipt =
    row.current.quantity === rebuilt.after.quantity &&
    row.current.totalValue === rebuilt.after.totalValue &&
    row.current.costMemory === rebuilt.after.costMemory;
  const rate = unchangedSinceReceipt
    ? rebuilt.before.costMemory
    : qty.isZero() || value.isZero()
      ? row.current.costMemory
      : value.div(qty).toFixed(7);
  return {
    stockItemId: row.stockItemId,
    movementId: row.movementId,
    quantity: row.quantity,
    grossValue: row.gross,
    inventoryValue: receivedValue,
    settlementVariance: variance,
    before: row.current,
    after: { quantity: qty.toFixed(3), totalValue: value.toFixed(2), costMemory: rate },
    shortageAdded: MoneyDecimal.max(0, qty.negated()).minus(MoneyDecimal.max(0, currentQty.negated())).toFixed(3),
  };
}

function verifyResultingBalance(qty: InstanceType<typeof MoneyDecimal>, value: InstanceType<typeof MoneyDecimal>) {
  if ((qty.isZero() && !value.isZero()) || (qty.gt(0) && value.lt(0)) || (qty.lt(0) && !value.lt(0))) {
    throw new Error("The resulting stock quantity and value need separate reconciliation");
  }
}
