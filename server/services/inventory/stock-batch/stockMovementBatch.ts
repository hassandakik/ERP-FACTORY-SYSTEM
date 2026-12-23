/**
 * The canonical journal of many movements of one document, appended once.
 *
 * postStockMovementTx checks the item, the locations and the idempotency key
 * and locks the item's journal rows for every movement. A batch makes the same
 * checks from one read each: stage() refuses a movement exactly where
 * postStockMovementTx would, and flush() appends the staged movements in the
 * order they were staged.
 *
 * Only movements that need no balance check belong here: a receipt, or one
 * whose document already decided that stock may go negative.
 */
import { and, asc, eq, inArray } from "drizzle-orm";

import { locations, stockItems } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import {
  canonicalStockMovementAudit,
  canonicalStockMovementRequests,
  canonicalStockMovements,
} from "../canonicalStockMovementTables";
import {
  assertMovementOwnership,
  createDatabaseStockMovementAdapter,
  movementAuditValues,
  movementJournalValues,
  movementRequestValues,
  toMovementRecord,
} from "../databaseStockMovementAdapter";
import {
  StockMovementValidationError,
  validateStockMovementRequest,
  type StockMovementRecord,
  type StockMovementRequest,
  type StockMovementResult,
  type ValidatedStockMovement,
} from "../stockMovementIntegrityService";
import { sortedStockRowKeys, statementChunks, stockRowKeyCondition, type StockRowKey } from "./stockRowKeys";

interface StagedMovement {
  request: StockMovementRequest;
  validated: ValidatedStockMovement;
}

const adapter = createDatabaseStockMovementAdapter();

export class StockMovementBatch {
  /** By idempotency key: a key staged twice is a replay of its first movement, as in the journal. */
  private readonly staged = new Map<string, StagedMovement>();

  constructor(
    private readonly tx: DbTransaction,
    private readonly companyId: number,
    private readonly ownedItems: ReadonlySet<number>,
    private readonly knownLocations: ReadonlySet<number>
  ) {}

  /** Validates one movement and queues it; returns its value. */
  stage(request: StockMovementRequest): { value: string } {
    const validated = validateStockMovementRequest(request);
    if (request.companyId !== this.companyId) throw new Error("A stock movement batch belongs to one company");
    if (!request.allowNegativeStock && request.kind !== "receipt") {
      throw new Error("A batched stock movement cannot check the available balance");
    }
    const key = request.source.idempotencyKey;
    if (this.staged.has(key)) return { value: validated.value };
    assertMovementOwnership(
      { companyId: this.companyId, stockItemId: request.stockItemId, locationIds: validated.locationIds },
      this.ownedItems,
      this.knownLocations
    );
    this.staged.set(key, { request, validated });
    return { value: validated.value };
  }

  /** Appends the staged movements; the results are by idempotency key. */
  async flush(): Promise<Map<string, StockMovementResult>> {
    const results = new Map<string, StockMovementResult>();
    if (this.staged.size === 0) return results;
    await assertTransactionCompanyScope(this.tx, this.companyId);
    await this.readReplays(results);
    const fresh = [...this.staged].filter(([key]) => !results.has(key)).map(([, movement]) => movement);
    if (fresh.length === 0) return results;
    await this.lockJournal(fresh);
    const appended = await this.append(fresh);
    for (const { request, validated } of fresh) {
      const key = request.source.idempotencyKey;
      const movements = appended.get(key) ?? [];
      if (movements.length !== validated.rows.length) {
        throw new StockMovementValidationError(
          "STOCK_MOVEMENT_APPEND_INCOMPLETE",
          `Expected ${validated.rows.length} movement rows but received ${movements.length}`
        );
      }
      results.set(key, { movements, quantity: validated.quantity, value: validated.value, idempotent: false });
    }
    await this.recordEvidence(fresh, results);
    return results;
  }

  private async readReplays(results: Map<string, StockMovementResult>): Promise<void> {
    const posted = await this.tx
      .select({ idempotencyKey: canonicalStockMovementRequests.idempotencyKey })
      .from(canonicalStockMovementRequests)
      .where(
        and(
          eq(canonicalStockMovementRequests.companyId, this.companyId),
          inArray(canonicalStockMovementRequests.idempotencyKey, [...this.staged.keys()])
        )
      );
    for (const { idempotencyKey } of posted) {
      const source = this.staged.get(idempotencyKey)?.request.source;
      if (!source) continue;
      const existing = await adapter.findExisting({ tx: this.tx, companyId: this.companyId, source });
      if (existing) results.set(idempotencyKey, { ...existing, idempotent: true });
    }
  }

  /** The row locks postStockMovementTx takes for each item, in one statement and one order. */
  private async lockJournal(movements: readonly StagedMovement[]): Promise<void> {
    const keys: StockRowKey[] = movements.flatMap(({ request, validated }) =>
      validated.locationIds.map((locationId) => ({ locationId, stockItemId: request.stockItemId }))
    );
    await this.tx
      .select({ id: canonicalStockMovements.id })
      .from(canonicalStockMovements)
      .where(
        and(
          eq(canonicalStockMovements.companyId, this.companyId),
          stockRowKeyCondition(
            canonicalStockMovements.locationId,
            canonicalStockMovements.stockItemId,
            sortedStockRowKeys(keys)
          )
        )
      )
      .orderBy(asc(canonicalStockMovements.id))
      .for("update");
  }

  private async append(movements: readonly StagedMovement[]): Promise<Map<string, StockMovementRecord[]>> {
    const appended = new Map<string, StockMovementRecord[]>();
    const rows = movements.flatMap(({ request, validated }) => movementJournalValues(request, validated.rows));
    for (const chunk of statementChunks(rows)) {
      const inserted = await this.tx.insert(canonicalStockMovements).values(chunk).returning();
      // Ids are assigned in line order; a transfer's movements are its source's, then its destination's.
      inserted.sort((a, b) => Number(a.id) - Number(b.id));
      for (const row of inserted) {
        appended.set(row.idempotencyKey, [...(appended.get(row.idempotencyKey) ?? []), toMovementRecord(row)]);
      }
    }
    return appended;
  }

  private async recordEvidence(
    movements: readonly StagedMovement[],
    results: ReadonlyMap<string, StockMovementResult>
  ): Promise<void> {
    const recorded = movements.map(({ request, validated }) => ({
      request,
      validated,
      movementIds: (results.get(request.source.idempotencyKey)?.movements ?? []).map((movement) => movement.id),
    }));
    for (const chunk of statementChunks(recorded)) {
      await this.tx
        .insert(canonicalStockMovementRequests)
        .values(
          chunk.map(({ request, movementIds }) => movementRequestValues(this.companyId, request.source, movementIds))
        );
      await this.tx
        .insert(canonicalStockMovementAudit)
        .values(
          chunk.map(({ request, validated, movementIds }) =>
            movementAuditValues(request, movementIds, validated.quantity, validated.value)
          )
        );
    }
  }
}

/** Reads which of the document's stock items and locations a movement may name. */
export async function openStockMovementBatchTx(
  tx: DbTransaction,
  input: { companyId: number; stockItemIds: Iterable<number>; locationIds: Iterable<number> }
): Promise<StockMovementBatch> {
  const companyId = await assertTransactionCompanyScope(tx, input.companyId);
  const itemIds = [...new Set(input.stockItemIds)];
  const locationIds = [...new Set(input.locationIds)];
  const items = itemIds.length
    ? await tx
        .select({ id: stockItems.id })
        .from(stockItems)
        .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds)))
    : [];
  const known = locationIds.length
    ? await tx.select({ id: locations.id }).from(locations).where(inArray(locations.id, locationIds))
    : [];
  return new StockMovementBatch(
    tx,
    companyId,
    new Set(items.map((row) => Number(row.id))),
    new Set(known.map((row) => Number(row.id)))
  );
}
