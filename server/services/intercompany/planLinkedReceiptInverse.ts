/** Arithmetic and evidence cross-check for a future linked-receipt compensation.
 * Inputs are already verified, transaction-scoped facts. This function does
 * not establish provenance, grant authority, access the database or post.
 */
type Exact = string;
type StockFact = {
  receiptId: number;
  stockItemId: number;
  companyId: number;
  locationId: number;
  latestMovementId: number;
  originalMovementId: number;
  hasDownstreamReference: boolean;
  hasUnresolvedLegacyMovement: boolean;
  beforeImageVerified: boolean;
  quantity: Exact;
  value: Exact;
  beforeQuantity: Exact;
  beforeValue: Exact;
  currentQuantity: Exact;
  currentValue: Exact;
};

type JournalFact = {
  id: number;
  companyId: number;
  active: boolean;
  verifiedSourceAndOpposingAccounts: boolean;
  hasLaterCorrection: boolean;
  lines: readonly {
    companyId: number;
    ledgerAccountId: number;
    debit: Exact;
    credit: Exact;
  }[];
};

export type LinkedReceiptInverseFacts = {
  companyId: number;
  destinationCompanyId: number;
  locationId: number;
  activeReceiptId: number;
  expectedReceiptId: number;
  alreadyReversed: boolean;
  periodOpen: boolean;
  actualPaymentNotReversed: boolean;
  basis: "historical-periodic" | "git";
  landedCost: Exact;
  localCharges: Exact;
  receiptJournal: JournalFact | null;
  localJournal: JournalFact | null;
  items: readonly StockFact[];
};

function requireFact(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function validId(id: number): boolean {
  return Number.isSafeInteger(id) && id > 0;
}

function exact(raw: Exact, scale: number): bigint {
  const matched = /^(\d{1,18})(?:\.(\d+))?$/.exec(raw);
  requireFact(
    matched && (matched[2] ?? "").length <= scale,
    "Invalid exact receipt amount",
  );
  return BigInt(matched[1] + (matched[2] ?? "").padEnd(scale, "0"));
}

function invertStock(f: LinkedReceiptInverseFacts, item: StockFact) {
  requireFact(
    validId(item.stockItemId) &&
      validId(item.originalMovementId) &&
      item.receiptId === f.expectedReceiptId &&
      item.latestMovementId === item.originalMovementId &&
      item.companyId === f.companyId &&
      item.locationId === f.locationId &&
      item.hasDownstreamReference === false &&
      item.hasUnresolvedLegacyMovement === false &&
      item.beforeImageVerified === true,
    "Unverified original stock or subsequent inventory use",
  );
  const q = exact(item.quantity, 3);
  const v = exact(item.value, 2);
  requireFact(
    q > 0n &&
      exact(item.beforeQuantity, 3) + q === exact(item.currentQuantity, 3) &&
      exact(item.beforeValue, 2) + v === exact(item.currentValue, 2),
    "Current stock does not match the original receipt post-image",
  );
  return {
    stockItemId: item.stockItemId,
    movementId: item.originalMovementId,
    quantity: item.quantity,
    value: item.value,
  };
}

function invertJournal(
  companyId: number,
  doc: JournalFact | null,
  expected: bigint,
) {
  if (expected === 0n) {
    requireFact(doc === null, "Unexpected receipt journal");
    return null;
  }
  requireFact(
    doc &&
      validId(doc.id) &&
      doc.companyId === companyId &&
      doc.active === true &&
      doc.verifiedSourceAndOpposingAccounts === true &&
      doc.hasLaterCorrection === false &&
      doc.lines.length >= 2,
    "Unverified receipt journal or later correction",
  );
  let debit = 0n;
  let credit = 0n;
  const lines = doc.lines.map((line) => {
    const d = exact(line.debit, 2);
    const c = exact(line.credit, 2);
    requireFact(
      validId(line.ledgerAccountId) &&
        line.companyId === companyId &&
        d > 0n !== c > 0n,
      "Invalid receipt journal line",
    );
    debit += d;
    credit += c;
    return {
      ledgerAccountId: line.ledgerAccountId,
      debit: line.credit,
      credit: line.debit,
    };
  });
  requireFact(
    debit === expected && credit === expected,
    "Receipt journal does not match the posted amount",
  );
  return { originalVoucherId: doc.id, lines };
}

export function planLinkedReceiptInverse(f: LinkedReceiptInverseFacts) {
  requireFact(
    validId(f.companyId) &&
      f.companyId === f.destinationCompanyId &&
      validId(f.locationId),
    "Wrong receiving company or location",
  );
  requireFact(
    validId(f.activeReceiptId) &&
      f.activeReceiptId === f.expectedReceiptId &&
      f.alreadyReversed === false,
    "Stale receipt or repeated reversal",
  );
  requireFact(
    f.periodOpen === true && f.actualPaymentNotReversed === true,
    "Closed posting period or unreviewed payment",
  );
  requireFact(
    f.basis === "historical-periodic" || f.basis === "git",
    "Unknown receipt accounting basis",
  );
  const stock = f.items.map((item) => invertStock(f, item));
  requireFact(
    stock.length > 0 &&
      new Set(stock.map((item) => item.stockItemId)).size === stock.length &&
      new Set(stock.map((item) => item.movementId)).size === stock.length,
    "Missing or duplicated receipt stock evidence",
  );
  const landed = exact(f.landedCost, 2);
  const local = exact(f.localCharges, 2);
  const net = stock.reduce((sum, item) => sum + exact(item.value, 2), 0n);
  requireFact(
    landed > 0n && net === landed + local,
    "Stock values do not match the posted receipt",
  );
  const receipt = invertJournal(
    f.companyId,
    f.receiptJournal,
    f.basis === "git" ? landed : 0n,
  );
  const charges = invertJournal(f.companyId, f.localJournal, local);
  requireFact(
    !receipt ||
      !charges ||
      receipt.originalVoucherId !== charges.originalVoucherId,
    "Receipt journal used twice",
  );
  return { stock, receipt, charges };
}
