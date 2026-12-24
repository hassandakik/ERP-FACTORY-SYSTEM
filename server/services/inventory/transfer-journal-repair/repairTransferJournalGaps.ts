/**
 * Adds the journal movements that transfer edits before 3.44.7 left out.
 *
 * Only journal rows are written: stock, values and vouchers do not change. The
 * repair refuses as a whole unless every transfer still lacks exactly the
 * listed movements.
 *
 * Each pair takes unused ids next to the movement it belongs with instead of
 * new ones, because id order is the journal's time order: the valuation check
 * counts a snapshot of the stock plus every movement with a later id, so a gap
 * from before the snapshot must be filled before it or it would count twice.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import {
  canonicalStockMovementAudit,
  canonicalStockMovementRequests,
  canonicalStockMovements,
} from "../canonicalStockMovementTables";
import { movementAuditValues, movementJournalValues, movementRequestValues } from "../databaseStockMovementAdapter";
import { validateStockMovementRequest, type StockMovementRequest } from "../stockMovementIntegrityService";
import {
  countPostedTransfers,
  findUnusedIdPair,
  readOpeningIssue,
  readStockAgainstJournal,
  readTransferDifferences,
  readValuationCutoff,
} from "./transferJournalGapReads";
import type { TransferJournalGap } from "./transferJournalGaps";

const ACTOR = {
  userId: "system",
  username: "transfer-journal-repair",
  reason: "Movement left out when an item was taken from several locations (fixed in 3.44.7)",
};

/** Nothing was written; `reason` says what no longer matches the review. */
export class TransferJournalRepairRefusal extends Error {
  constructor(readonly reason: string) {
    super("transfer-journal-repair-refused");
  }
}

function refuse(reason: string): never {
  throw new TransferJournalRepairRefusal(reason);
}

function expectedDifferences(gaps: readonly TransferJournalGap[]): Map<string, string> {
  return new Map(
    gaps.flatMap((gap): Array<[string, string]> => [
      [`${gap.transferId}:${gap.stockItemId}:${gap.sourceLocationId}`, `-${gap.quantity}`],
      [`${gap.transferId}:${gap.stockItemId}:${gap.destinationLocationId}`, gap.quantity],
    ])
  );
}

function movementOf(companyId: number, gap: TransferJournalGap, occurredAt: string): StockMovementRequest {
  const { transferId, stockItemId, sourceLocationId, destinationLocationId } = gap;
  return {
    companyId,
    stockItemId,
    kind: "transfer",
    quantity: gap.quantity,
    unitCost: gap.unitCost,
    fromLocationId: sourceLocationId,
    toLocationId: destinationLocationId,
    occurredAt,
    source: {
      sourceType: "stock-transfer",
      sourceId: String(transferId),
      idempotencyKey: `stock-transfer:${transferId}:journal-repair:${stockItemId}:${sourceLocationId}:${destinationLocationId}`,
    },
    allowNegativeStock: true,
    actor: ACTOR,
  };
}

async function fillGap(tx: DbTransaction, companyId: number, gap: TransferJournalGap, cutoff: number) {
  const opening = await readOpeningIssue(tx, companyId, gap);
  if (!opening)
    refuse(`transfer ${gap.transferId} has no revision ${gap.openedByRevision} for item ${gap.stockItemId}`);
  const beforeSnapshot = Number(opening.id) <= cutoff;
  const firstId = await findUnusedIdPair(tx, Number(opening.id), beforeSnapshot ? cutoff : Number.MAX_SAFE_INTEGER);
  if (firstId === null) refuse(`no unused journal ids near ${opening.id}`);

  const request = movementOf(companyId, gap, opening.occurredAt);
  const validated = validateStockMovementRequest(request);
  const rows = movementJournalValues(request, validated.rows).map((row, index) => ({ ...row, id: firstId + index }));
  const ids = rows.map((row) => row.id);
  await tx.insert(canonicalStockMovements).values(rows);
  await tx.insert(canonicalStockMovementRequests).values(movementRequestValues(companyId, request.source, ids));
  await tx
    .insert(canonicalStockMovementAudit)
    .values(movementAuditValues(request, ids, validated.quantity, validated.value));
  return { ...gap, journalIds: ids, occurredAt: opening.occurredAt, beforeSnapshot, value: validated.value };
}

/** Fills the gaps on the caller's transaction; a second run finds nothing missing and writes nothing. */
export async function repairTransferJournalGapsTx(
  tx: DbTransaction,
  input: { companyId: number; gaps: readonly TransferJournalGap[] }
) {
  const companyId = await assertTransactionCompanyScope(tx, input.companyId);
  const transferIds = [...new Set(input.gaps.map((gap) => gap.transferId))];
  if ((await countPostedTransfers(tx, companyId, transferIds)) !== transferIds.length) {
    refuse("a transfer was deleted, suspended or belongs to another company");
  }
  await tx.execute(sql`LOCK TABLE canonical_stock_movements IN SHARE ROW EXCLUSIVE MODE`);

  const missing = await readTransferDifferences(tx, companyId, transferIds);
  if (missing.size === 0) return { status: "already-complete" as const, added: [], stock: [] };
  const expected = expectedDifferences(input.gaps);
  const places = new Set([...missing.keys(), ...expected.keys()]);
  const changed = [...places].filter((place) => missing.get(place) !== expected.get(place));
  if (changed.length) refuse(`the journal changed since it was reviewed at ${changed.join(", ")}`);

  const cutoff = await readValuationCutoff(tx, companyId);
  const before = new Map(
    (await readStockAgainstJournal(tx, companyId, input.gaps)).map((row) => [row.place, row.difference])
  );
  const added = [];
  for (const gap of input.gaps) added.push(await fillGap(tx, companyId, gap, cutoff));

  if ((await readTransferDifferences(tx, companyId, transferIds)).size) refuse("a transfer is still incomplete");
  const stock = (await readStockAgainstJournal(tx, companyId, input.gaps)).map((row) => ({
    itemAndLocation: row.place,
    stock: row.stock,
    differenceBefore: before.get(row.place) ?? "0",
    differenceAfter: row.difference,
  }));
  const worse = stock.filter((row) => toMoney(row.differenceAfter).abs().gt(toMoney(row.differenceBefore).abs()));
  if (worse.length) refuse(`stock would match the journal less well: ${JSON.stringify(worse)}`);
  return { status: "repaired" as const, added, stock };
}
