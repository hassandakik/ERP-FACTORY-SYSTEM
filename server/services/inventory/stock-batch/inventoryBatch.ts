/**
 * Many stock movements of one document, costed in memory and written once.
 *
 * adjustInventory reads, locks and writes the row for every line, which is
 * most of the statements of a long sale or transfer. A batch instead locks
 * every row the document touches in one statement, in (location, stock item)
 * order, so two documents over the same items cannot deadlock however their
 * lines are ordered. Each line is then planned on the balance the previous
 * line left (planInventoryAdjustment, the plan adjustInventory itself writes),
 * and flush() writes the final balances and shortage layers.
 *
 * Nothing reaches the database between openInventoryBatchTx and flush(), so a
 * caller must not read these rows with SQL in between, and must flush before
 * it writes anything that depends on them. A thrown error leaves the caller's
 * transaction to roll back, as before.
 */
import Decimal from "decimal.js";
import { inArray, sql } from "drizzle-orm";

import { inventoryNegativeLayers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { QTY_DP, provisionalLayerRate, type AdjustInventoryResult } from "../../../inventoryHelperCreateNegativeLayer";
import { consumeNegativeLayers } from "../../../inventoryHelperReceiptOutcome";
import { logger } from "../../../lib/logger";
import { resultRows } from "../../../lib/queryResult";
import type { LockedInventoryRow } from "../../../storage/inventoryRowLock";
import { leavesNoShortage, warnResolvedLayers } from "../clearResolvedNegativeLayers";
import {
  exactValueReceipt,
  planExactReversal,
  planInventoryAdjustment,
  type ExactReversalResult,
  type InventoryAdjustment,
  type InventoryBalanceWrite,
  type PlannedShortage,
} from "./inventoryMovementPlan";
import { statementChunks, stockRowKey, type StockRowKey } from "./stockRowKeys";

/** Which document a shortage layer is attributed to. */
export interface MovementSource {
  sourceVoucherType?: string;
  sourceVoucherId?: number;
}

export type BatchRow = LockedInventoryRow & {
  /** False for the placeholder of a row that did not exist until its first movement. */
  existed: boolean;
  moved: boolean;
};

export type BatchLayer = StockRowKey &
  MovementSource & {
    /** Null while the layer only exists in the batch. */
    id: number | null;
    companyId: number;
    qty: string;
    provisional_rate: string;
    changed: boolean;
    removed: boolean;
  };

export class InventoryBatch {
  /** Layers this document creates, oldest first: settlement consumes them by id. */
  private readonly added: BatchLayer[] = [];

  constructor(
    private readonly tx: DbTransaction,
    private readonly companyId: number,
    private readonly rows: Map<string, BatchRow>,
    /** Every layer of the batch's rows, oldest first. */
    private readonly layers: Map<string, BatchLayer[]>
  ) {}

  /** The row as the movements so far leave it; undefined when it does not exist yet. */
  balance(locationId: number, stockItemId: number): Readonly<LockedInventoryRow> | undefined {
    const row = this.rows.get(stockRowKey(locationId, stockItemId));
    return row?.existed ? row : undefined;
  }

  /** adjustInventory for one line. */
  adjust(movement: InventoryAdjustment & MovementSource): AdjustInventoryResult {
    const key: StockRowKey = { locationId: movement.locationId, stockItemId: movement.stockItemId };
    const row = this.rows.get(stockRowKey(key.locationId, key.stockItemId));
    if (!row) throw new Error("inventory-batch-row-not-held");
    const plan = planInventoryAdjustment(row.existed ? row : null, movement);
    if (plan.settlement) this.settle(key, plan.settlement);
    store(row, plan.write);
    if (plan.shortage) this.addLayer(key, plan.shortage, movement);
    if (leavesNoShortage(plan.write.quantity)) this.clearLayers(key);
    return plan.result;
  }

  /** receiveInventoryAtValue for one line. */
  receiveAtValue({
    quantity,
    value,
    captureExactReceiptImage,
    ...line
  }: StockRowKey &
    MovementSource & {
      quantity: Decimal.Value;
      value: Decimal.Value;
      captureExactReceiptImage?: boolean;
    }): AdjustInventoryResult {
    return this.adjust({ ...line, ...exactValueReceipt({ quantity, value, captureExactReceiptImage }) });
  }

  /** reverseInventoryByExactValue for one line: null, and nothing moved, when the row does not exist. */
  reverseExact(
    movement: StockRowKey & MovementSource & { quantity: number; value: Decimal.Value }
  ): ExactReversalResult | null {
    const { locationId, stockItemId } = movement;
    const row = this.rows.get(stockRowKey(locationId, stockItemId));
    if (!row?.existed) {
      logger.warn(`[reverseInventoryByExactValue] No inventory row to reverse: loc=${locationId} item=${stockItemId}`);
      return null;
    }
    const plan = planExactReversal(row, movement.quantity, movement.value);
    if (plan.shortage) this.addLayer({ locationId, stockItemId }, plan.shortage, movement);
    store(row, plan.write);
    return plan.result;
  }

  /** Writes the final layers and balances. The batch must not be used afterwards. */
  async flush(): Promise<void> {
    await this.flushLayers();
    const moved = [...this.rows.values()].filter((row) => row.moved);
    // A placeholder is only made for a row the document moves; leaving one would add an empty stock row.
    if ([...this.rows.values()].some((row) => !row.existed)) {
      throw new Error("inventory-batch-unmoved-placeholder");
    }
    if (moved.length === 0) return;
    const balances = moved.map(({ id, quantity, average_rate, total_value }) => ({
      id,
      quantity,
      average_rate,
      total_value,
    }));
    const written = await this.tx.execute(sql`
      UPDATE inventory AS i
      SET quantity     = b.quantity,
          average_rate = b.average_rate,
          total_value  = b.total_value,
          last_updated = NOW()
      FROM jsonb_to_recordset(${JSON.stringify(balances)}::jsonb)
        AS b(id int, quantity numeric, average_rate numeric, total_value numeric)
      WHERE i.id = b.id AND i.company_id = ${this.companyId}
      RETURNING i.id
    `);
    if (resultRows(written).length !== moved.length) {
      throw new Error("inventory-batch-row-not-written");
    }
  }

  private layersOf(key: StockRowKey): BatchLayer[] {
    return (this.layers.get(stockRowKey(key.locationId, key.stockItemId)) ?? []).filter((layer) => !layer.removed);
  }

  private addLayer(key: StockRowKey, shortage: PlannedShortage, source: MovementSource): void {
    const mapKey = stockRowKey(key.locationId, key.stockItemId);
    const layer: BatchLayer = {
      ...key,
      id: null,
      companyId: this.companyId,
      qty: shortage.qty.toFixed(QTY_DP),
      provisional_rate: provisionalLayerRate(shortage.rate),
      sourceVoucherType: source.sourceVoucherType,
      sourceVoucherId: source.sourceVoucherId,
      changed: false,
      removed: false,
    };
    this.layers.set(mapKey, [...(this.layers.get(mapKey) ?? []), layer]);
    this.added.push(layer);
  }

  private settle(key: StockRowKey, settlement: { quantity: Decimal; rate: Decimal }): void {
    const settled = consumeNegativeLayers(this.layersOf(key), settlement.quantity, settlement.rate, key);
    for (const { layer, remainder } of settled) {
      if (remainder === null) {
        layer.removed = true;
      } else {
        layer.qty = remainder;
        layer.changed = true;
      }
    }
  }

  private clearLayers(key: StockRowKey): void {
    const resolved = this.layersOf(key).filter((layer) => layer.companyId === this.companyId);
    for (const layer of resolved) layer.removed = true;
    warnResolvedLayers({ companyId: this.companyId, ...key }, resolved);
  }

  private async flushLayers(): Promise<void> {
    const stored = [...this.layers.values()]
      .flat()
      .filter((layer): layer is BatchLayer & { id: number } => layer.id !== null);
    const removed = stored.filter((layer) => layer.removed).map((layer) => layer.id);
    if (removed.length > 0) {
      await this.tx.delete(inventoryNegativeLayers).where(inArray(inventoryNegativeLayers.id, removed));
    }
    const changed = stored.filter((layer) => layer.changed && !layer.removed).map(({ id, qty }) => ({ id, qty }));
    if (changed.length > 0) {
      await this.tx.execute(sql`
        UPDATE inventory_negative_layers AS l
        SET qty = c.qty, updated_at = NOW()
        FROM jsonb_to_recordset(${JSON.stringify(changed)}::jsonb) AS c(id int, qty numeric)
        WHERE l.id = c.id
      `);
    }
    for (const chunk of statementChunks(this.added.filter((layer) => !layer.removed))) {
      await this.tx.insert(inventoryNegativeLayers).values(
        chunk.map((layer) => ({
          companyId: layer.companyId,
          locationId: layer.locationId,
          stockItemId: layer.stockItemId,
          qty: layer.qty,
          provisionalRate: layer.provisional_rate,
          sourceVoucherType: layer.sourceVoucherType ?? null,
          sourceVoucherId: layer.sourceVoucherId ?? null,
        }))
      );
    }
  }
}

function store(row: BatchRow, write: InventoryBalanceWrite): void {
  row.quantity = write.quantity;
  row.average_rate = write.averageRate;
  row.total_value = write.totalValue;
  row.existed = true;
  row.moved = true;
}
