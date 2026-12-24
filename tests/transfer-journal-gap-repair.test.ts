/**
 * Transfers edited before 3.44.5 lost the journal movement of an item's second
 * source. The repair adds exactly that movement, in its place in time, and
 * changes no stock.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import {
  finalizeOptionalStockTransfer,
  reopenStockTransferAsDraft,
  saveStockTransferLifecycle,
} from "../server/services/stock-transfer-lifecycle/stockTransferLifecycle";
import { repairTransferJournalGapsTx } from "../server/services/inventory/transfer-journal-repair/repairTransferJournalGaps";
import {
  TRANSFER_JOURNAL_GAPS,
  type TransferJournalGap,
} from "../server/services/inventory/transfer-journal-repair/transferJournalGaps";
import { addLocation, addStockItems, putOnShelf } from "./helpers/characterizationStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function depot(w: FactoryWorld) {
  const [item] = (await addStockItems(w, 1)).ids;
  const north = await addLocation(w, "North");
  const south = await addLocation(w, "South");
  const shop = await addLocation(w, "Shop");
  for (const place of [north, south]) await putOnShelf(w, place, item, { quantity: "100", rate: "2.5", value: "250" });

  const line = (sourceLocationId: number, quantity: number) => ({
    sourceLocationId,
    stockItemId: item,
    quantity,
    rate: 2.5,
  });
  /** Creates and edits a transfer, then removes the south movement as the old key did. */
  const damagedTransfer = async (): Promise<{ voucherId: number; gap: TransferJournalGap }> => {
    const created = await w.agent.post("/api/stock-transfer-orders").send({
      destinationLocationId: shop,
      voucherDate: "2026-06-15",
      notes: "",
      allowNegativeInventory: true,
      items: [line(north, 1)],
    });
    expect(created.status, created.text).toBe(201);
    const transferId = Number(created.body.transfer.id);
    await saveStockTransferLifecycle({
      companyId: w.companyId,
      transferId,
      destinationLocationId: shop,
      notes: "",
      items: [line(north, 4), line(south, 7)],
    });
    const prefix = `stock-transfer:${transferId}:rev1:issue:${item}`;
    for (const table of ["movements", "movement_requests", "movement_audit"]) {
      const name = `canonical_stock_${table}`;
      await w.q(`DELETE FROM ${name} WHERE idempotency_key = $1`, [`${prefix}:${south}:${shop}`]);
      await w.q(`UPDATE ${name} SET idempotency_key = $1 WHERE idempotency_key = $2`, [
        prefix,
        `${prefix}:${north}:${shop}`,
      ]);
    }
    return {
      voucherId: Number(created.body.voucher.id),
      gap: {
        transferId,
        stockItemId: item,
        sourceLocationId: south,
        destinationLocationId: shop,
        quantity: "7",
        unitCost: "2.50",
        openedByRevision: 1,
      },
    };
  };

  const first = await damagedTransfer();
  // A later movement, then the valuation snapshot, as in production.
  await reopenAndPost(w, (await cleanTransfer()).voucherId);
  await w.q(
    `INSERT INTO phase3_inventory_valuation_baselines (company_id, stock_item_id, location_id, quantity, average_rate, total_value)
     SELECT company_id, stock_item_id, location_id, quantity, average_rate, total_value FROM inventory WHERE company_id = $1`,
    [w.companyId]
  );
  await w.q(
    `INSERT INTO phase3_inventory_valuation_cutovers (company_id, movement_cutoff_id)
     SELECT company_id, MAX(id) FROM canonical_stock_movements WHERE company_id = $1 GROUP BY company_id`,
    [w.companyId]
  );
  const second = await damagedTransfer();
  await cleanTransfer();
  return { first, second, gaps: [first.gap, second.gap], line, north };

  async function cleanTransfer() {
    const res = await w.agent.post("/api/stock-transfer-orders").send({
      destinationLocationId: shop,
      voucherDate: "2026-06-16",
      notes: "",
      allowNegativeInventory: true,
      items: [line(north, 1)],
    });
    expect(res.status, res.text).toBe(201);
    return { voucherId: Number(res.body.voucher.id) };
  }
}

async function reopenAndPost(w: FactoryWorld, voucherId: number) {
  await reopenStockTransferAsDraft(w.companyId, voucherId);
  await finalizeOptionalStockTransfer(w.companyId, voucherId);
}

const repair = (w: FactoryWorld, gaps: readonly TransferJournalGap[]) =>
  db.transaction((tx) => repairTransferJournalGapsTx(tx, { companyId: w.companyId, gaps }));

const stockRows = (w: FactoryWorld) => w.q(`SELECT * FROM inventory WHERE company_id = $1 ORDER BY id`, [w.companyId]);
const journalRows = (w: FactoryWorld) =>
  w.q<{ id: string }>(`SELECT * FROM canonical_stock_movements WHERE company_id = $1 ORDER BY id`, [w.companyId]);

describe("transfer journal gap repair", () => {
  it("adds the lost movements on their side of the valuation snapshot and leaves stock alone", () =>
    withFactoryWorld(async (w) => {
      const { first, second, gaps } = await depot(w);
      const [stock, journal] = [await stockRows(w), await journalRows(w)];
      const [{ cutoff }] = await w.q<{ cutoff: string }>(
        `SELECT movement_cutoff_id AS cutoff FROM phase3_inventory_valuation_cutovers WHERE company_id = $1`,
        [w.companyId]
      );

      const report = await repair(w, gaps);

      expect(report.status).toBe("repaired");
      expect(report.added.map((row) => [row.transferId, row.beforeSnapshot])).toEqual([
        [first.gap.transferId, true],
        [second.gap.transferId, false],
      ]);
      expect(report.added[0].journalIds.every((id) => id <= Number(cutoff))).toBe(true);
      expect(report.added[1].journalIds.every((id) => id > Number(cutoff))).toBe(true);
      // Stock, the snapshot and the journal after it now agree everywhere.
      expect(report.stock.map((row) => row.differenceAfter)).toEqual(["0", "0"]);
      expect(report.stock.map((row) => row.differenceBefore)).toEqual(["-7", "7"]);
      expect(await stockRows(w)).toEqual(stock);
      const old = new Set(journal.map((row) => row.id));
      const after = await journalRows(w);
      expect(after.filter((row) => old.has(row.id))).toEqual(journal);
      expect(after).toHaveLength(journal.length + 4);
      expect(await repair(w, gaps)).toEqual({ status: "already-complete", added: [], stock: [] });
    }));

  it("uses the unused ids just before the movement when none are left before the snapshot", () =>
    withFactoryWorld(async (w) => {
      const { first, gaps } = await depot(w);
      const mine = await w.q<{ id: string }>(
        `SELECT id FROM canonical_stock_movements WHERE source_id = $1 AND company_id = $2 ORDER BY id`,
        [String(first.gap.transferId), w.companyId]
      );
      // The edit's two reversal rows move into the hole behind it and leave theirs open instead.
      const [, , reversal, , , last] = mine.map((row) => Number(row.id));
      await w.q(`UPDATE canonical_stock_movements SET id = id + $1 WHERE id IN ($2, $3)`, [
        last + 1 - reversal,
        reversal,
        reversal + 1,
      ]);
      const report = await repair(w, gaps);
      expect(report.added[0]).toMatchObject({ journalIds: [reversal, reversal + 1], beforeSnapshot: true });
      expect(report.stock.map((row) => row.differenceAfter)).toEqual(["0", "0"]);
    }));

  it("lets a repaired transfer be suspended and posted again", () =>
    withFactoryWorld(async (w) => {
      const { first, second, gaps } = await depot(w);
      await repair(w, gaps);
      for (const { voucherId } of [first, second]) await reopenAndPost(w, voucherId);
      expect((await repair(w, gaps)).status).toBe("already-complete");
    }));

  it("writes nothing when a transfer changed after the review", () =>
    withFactoryWorld(async (w) => {
      const { second, gaps } = await depot(w);
      const journal = await journalRows(w);
      await expect(repair(w, [gaps[0], { ...gaps[1], quantity: "6" }])).rejects.toMatchObject({
        reason: expect.stringContaining("journal changed"),
      });
      expect(await journalRows(w)).toEqual(journal);
      await reopenStockTransferAsDraft(w.companyId, second.voucherId);
      await expect(repair(w, gaps)).rejects.toMatchObject({
        reason: expect.stringContaining("deleted, suspended"),
      });
    }));

  it("lists fourteen movements of nine transfers", () => {
    expect(TRANSFER_JOURNAL_GAPS).toHaveLength(14);
    expect(new Set(TRANSFER_JOURNAL_GAPS.map((gap) => gap.transferId)).size).toBe(9);
  });
});
