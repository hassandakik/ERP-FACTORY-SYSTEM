import { supplierCents, supplierMoney } from "../supplierTransferReconciliation";

type StatementLine = {
  entryId: number;
  voucherId: number;
  companyId: number;
  bookedDate: string;
  voucherNumber: string;
  voucherType: string;
  description: string | null;
  narration: string | null;
  debit: string | null;
  credit: string | null;
  baseDebit: string | null;
  baseCredit: string | null;
};
type Archive = {
  sourceSupplierId: number;
  cutoverDate: string;
  opening: string;
  originalClosing: string;
  targetVoucherId: number | null;
  rows: readonly (StatementLine & { countsInHistoricalBalance: boolean })[];
};
const debit = (row: StatementLine) => supplierCents(row.baseDebit ?? row.debit ?? "0");
const credit = (row: StatementLine) => supplierCents(row.baseCredit ?? row.credit ?? "0");
const value = (row: StatementLine) => debit(row) - credit(row);
const positiveId = (n: number) => Number.isSafeInteger(n) && n > 0;

type ContinuityInput = {
  asOf: string;
  propertiesCompanyId: number;
  targetSupplierId: number;
  targetOpening: string;
  targetClosing: string;
  archives: readonly Archive[];
  targetRows: readonly StatementLine[];
};

function validateLiveEntries(input: ContinuityInput, seenEntries: Set<number>) {
  if (!positiveId(input.propertiesCompanyId) || !positiveId(input.targetSupplierId))
    throw new Error("Invalid statement ownership");
  for (const row of input.targetRows) {
    if (
      row.companyId !== input.propertiesCompanyId ||
      row.bookedDate > input.asOf ||
      !positiveId(row.entryId) ||
      !positiveId(row.voucherId) ||
      seenEntries.has(row.entryId)
    )
      throw new Error("Invalid or repeated live supplier statement entry");
    seenEntries.add(row.entryId);
  }
}

function verifyArchive(h: Archive, originalOpening: bigint, closing: bigint, seenEntries: Set<number>) {
  const rows: Array<StatementLine & { origin: "original-history"; sourceSupplierId: number }> = [];
  let archived = originalOpening;
  for (const row of h.rows) {
    if (!row.countsInHistoricalBalance) continue;
    if (
      !positiveId(row.entryId) ||
      !positiveId(row.voucherId) ||
      row.bookedDate > h.cutoverDate ||
      seenEntries.has(row.entryId)
    )
      throw new Error("Duplicate or out-of-period original statement entry");
    seenEntries.add(row.entryId);
    archived += value(row);
    rows.push({ ...row, origin: "original-history", sourceSupplierId: h.sourceSupplierId });
  }
  if (archived !== closing) throw new Error("Original statement archive does not reconcile");
  return rows;
}

function verifyBridge(input: ContinuityInput, h: Archive, voucherId: number, closing: bigint) {
  const candidates = input.targetRows.filter((row) => row.voucherId === voucherId);
  if (
    candidates.length !== 1 ||
    candidates[0].bookedDate !== h.cutoverDate ||
    candidates[0].voucherType !== "Journal" ||
    value(candidates[0]) !== closing ||
    debit(candidates[0]) !== (closing > 0n ? closing : 0n) ||
    credit(candidates[0]) !== (closing < 0n ? -closing : 0n)
  )
    throw new Error("Actual Properties migration bridge differs from archived closing");
  return candidates[0].entryId;
}

/** Presentation continuity only. Replace the exact target migration bridge
 * with the source opening and actual archived lines; never count both.
 * Reconcile the ending signed balance to the real Properties ledger.
 * A date before a source was migrated is not a combined Properties statement.
 */
export function buildSupplierContinuityStatement(input: ContinuityInput) {
  const seenSources = new Set<number>(),
    seenEntries = new Set<number>(),
    bridgeIds = new Set<number>();
  const bridgeRows: Array<{ sourceSupplierId: number; voucherId: number; entryId: number; signedAmount: string }> = [];
  const rows: Array<
    StatementLine & { origin: "original-history" | "properties-ledger"; sourceSupplierId: number | null }
  > = [];
  let opening = supplierCents(input.targetOpening),
    archiveTotal = 0n;
  validateLiveEntries(input, seenEntries);
  for (const h of input.archives) {
    if (!positiveId(h.sourceSupplierId) || seenSources.has(h.sourceSupplierId) || h.cutoverDate > input.asOf)
      throw new Error("Repeated archive or statement date precedes its cutover");
    seenSources.add(h.sourceSupplierId);
    const originalOpening = supplierCents(h.opening),
      closing = supplierCents(h.originalClosing);
    opening += originalOpening;
    for (const row of verifyArchive(h, originalOpening, closing, seenEntries)) rows.push(row);
    archiveTotal += closing;
    if (closing === 0n) {
      if (h.targetVoucherId !== null) throw new Error("Zero archive cannot have a migration bridge");
    } else {
      if (h.targetVoucherId === null || bridgeIds.has(h.targetVoucherId))
        throw new Error("Missing or reused supplier migration bridge");
      const entryId = verifyBridge(input, h, h.targetVoucherId, closing);
      bridgeIds.add(h.targetVoucherId);
      bridgeRows.push({
        sourceSupplierId: h.sourceSupplierId,
        voucherId: h.targetVoucherId,
        entryId,
        signedAmount: supplierMoney(closing),
      });
    }
  }
  let liveClosing = supplierCents(input.targetOpening);
  for (const row of input.targetRows) {
    liveClosing += value(row);
    if (!bridgeIds.has(row.voucherId)) rows.push({ ...row, origin: "properties-ledger", sourceSupplierId: null });
  }
  const canonical = supplierCents(input.targetClosing);
  if (liveClosing !== canonical) throw new Error("Properties statement lines do not reconcile to its ledger");
  rows.sort((a, b) => a.bookedDate.localeCompare(b.bookedDate) || a.voucherId - b.voucherId || a.entryId - b.entryId);
  let running = opening;
  const timeline = rows.map((row) => {
    running += value(row);
    return {
      ...row,
      debitUsd: supplierMoney(debit(row)),
      creditUsd: supplierMoney(credit(row)),
      runningBalance: supplierMoney(running),
    };
  });
  if (running !== canonical) throw new Error("Combined historical statement would change the live closing balance");
  return {
    asOf: input.asOf,
    opening: supplierMoney(opening),
    originalArchivedClosing: supplierMoney(archiveTotal),
    liveTargetClosing: supplierMoney(canonical),
    combinedClosing: supplierMoney(running),
    bridgeRows,
    rows: timeline,
    difference: "0.00",
    displayOnly: true as const,
    countsInCurrentLedger: false as const,
  };
}
