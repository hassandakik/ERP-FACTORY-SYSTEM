/**
 * Retail stock that arrived in sacks: every piece keeps the cost of its own
 * sack through offloads, imports, sales and transfers, and an offload is
 * refused when an earlier offload record or its journal was altered.
 */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import {
  createRetailTransferDocumentTx,
  deleteRetailTransferDocumentTx,
} from "../server/services/retail/retail-transfer-documents/retailTransferDocuments";
import { ensureRetailAccountingSettingsTx } from "../server/services/retail/retail-accounting-settings/retailAccountingSettingsService";
import { offloadSubmittedSack, offloadSubmittedSacks } from "../server/services/retail/offloadSubmittedSack";
import { retailSackPosFixture } from "./helpers/retailSackPosFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

type Fixture = Awaited<ReturnType<typeof retailSackPosFixture>>;

const stockAt = async (w: FactoryWorld, locationId: number, variantId: number) => {
  const [row] = await w.q(
    `SELECT quantity::float8 AS quantity, average_cost::float8 AS average FROM retail_variant_inventory
      WHERE company_id=$1 AND location_id=$2 AND variant_id=$3`,
    [w.companyId, locationId, variantId]
  );
  return row;
};

/** Ten shirts worth 2.00 each, moved from the first shop to Main. */
async function offloaded(w: FactoryWorld) {
  const f = await retailSackPosFixture(w);
  const sack = await f.make("A", "20", 10);
  await f.offload([sack]);
  return { f, variantId: sack.batches[0].variantId };
}

async function importRow(w: FactoryWorld, variantId: number, location: string, qty: number, cost: number) {
  const [variant] = await w.q(
    `SELECT p.code, p.name, p.category, v.color, v.size, v.barcode FROM retail_product_variants v
       JOIN retail_products p ON p.id=v.product_id WHERE v.id=$1`,
    [variantId]
  );
  return ok(w, "post", "/api/retail/import", {
    idempotencyKey: `${w.tag}-import-${location}-${qty}-${cost}`,
    rows: [{ ...variant, location, qty, cost, price: 5 }],
  });
}

const move = (w: FactoryWorld, f: Fixture, variantId: number, quantity: number, toLocationId: number) =>
  db.transaction((tx) =>
    createRetailTransferDocumentTx(
      tx,
      w.companyId,
      { idempotencyKey: `${w.tag}-move`, fromLocationId: f.mainId, toLocationId, items: [{ variantId, quantity }] },
      f.actor,
      false
    )
  );

describe("importing a new cost over stock that came from a sack", () => {
  it("changes only the pieces that did not come from the sack", () =>
    withFactoryWorld(async (w) => {
      const { f, variantId } = await offloaded(w);
      await importRow(w, variantId, "Main", 15, 3);
      const mixed = await stockAt(w, f.mainId, variantId);
      expect(mixed.quantity).toBe(15);
      expect(mixed.average).toBeCloseTo((10 * 2 + 5 * 3) / 15, 5);

      await importRow(w, variantId, "Main", 15, 6);
      expect((await stockAt(w, f.mainId, variantId)).average).toBeCloseTo((10 * 2 + 5 * 6) / 15, 5);

      // A lower count takes the pieces from the sack first; the five others get the new cost.
      await importRow(w, variantId, "Main", 10, 9);
      expect(await stockAt(w, f.mainId, variantId)).toMatchObject({ quantity: 10, average: (5 * 2 + 5 * 9) / 10 });
    }));
});

describe("cancelling a transfer of sack stock", () => {
  it("is refused once the transferred pieces were sold, even when other pieces of the item are there", () =>
    withFactoryWorld(async (w) => {
      const { f, variantId } = await offloaded(w);
      const transfer = await move(w, f, variantId, 4, w.locationId);
      const sale = await f.sell("sold-out", variantId, 4, w.locationId);
      expect(sale.status, sale.text).toBeLessThan(300);
      const name = await w.q<{ name: string }>("SELECT name FROM locations WHERE id=$1", [w.locationId]);
      await importRow(w, variantId, name[0].name, 5, 3);

      await expect(
        db.transaction((tx) =>
          deleteRetailTransferDocumentTx(tx, w.companyId, transfer.operationId, 0, f.actor, () => undefined)
        )
      ).rejects.toThrow(/Original transferred pieces are no longer available/);
      expect(await stockAt(w, w.locationId, variantId)).toMatchObject({ quantity: 5, average: 3 });
      expect(await stockAt(w, f.mainId, variantId)).toMatchObject({ quantity: 6, average: 2 });
    }));
});

describe("offloading the rest of a sack", () => {
  const offloadSome = (w: FactoryWorld, f: Fixture, sackId: number, version: number, quantity: number, line: number) =>
    offloadSubmittedSack(
      w.companyId,
      sackId,
      {
        idempotencyKey: `${w.tag}-single-${version}`,
        expectedVersion: version,
        toLocationId: f.mainId,
        lines: [{ variantId: line, quantity }],
      },
      f.actor
    );

  it("is refused when an earlier offload or its journal was altered, and works when nothing was", () =>
    withFactoryWorld(async (w) => {
      const f = await retailSackPosFixture(w);
      const sack = await f.make("A", "10", 10);
      const variantId = sack.batches[0].variantId;
      const account = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance) VALUES($1,$2,'Main stock','Asset',0) RETURNING id",
        [w.companyId, `${w.tag}MAININV`]
      );
      await db.transaction((tx) => ensureRetailAccountingSettingsTx(tx, w.companyId, f.mainId));
      await w.q(
        "UPDATE retail_accounting_settings SET inventory_asset_ledger_account_id=$3 WHERE company_id=$1 AND location_id=$2",
        [w.companyId, f.mainId, account]
      );
      const first = await offloadSome(w, f, sack.id, sack.version, 4, variantId);
      expect(first).toMatchObject({ movedQuantity: 4, bookedValue: "4.00", remainingQuantity: 6, replayed: false });
      const rest = () => offloadSome(w, f, sack.id, first.version, 6, variantId);

      const metadata = "UPDATE retail_stock_operations SET metadata = metadata || $2::jsonb WHERE id=$1";
      const [event] = await w.q<{ metadata: { movedRanges: Record<string, unknown>[] } }>(
        "SELECT metadata FROM retail_stock_operations WHERE id=$1",
        [first.operationId]
      );
      const [range] = event.metadata.movedRanges;
      const fewer = { ...range, quantity: 3, value: "3.000000" };
      const altered: [string, unknown, RegExp][] = [
        [metadata, { movedRanges: [{ ...range, barcode: "OTHER" }] }, /piece allocation changed/],
        [metadata, { destinationAccountId: account + 1 }, /ownership or account mapping changed/],
        [metadata, { voucherId: null }, /unexpected journal/],
        [metadata, { movedRanges: [{ ...range, offset: 1 }] }, /does not cover the current moved pieces/],
        [
          metadata,
          {
            movedRanges: [fewer],
            movedQuantity: 3,
            movedValue: "3.000000",
            bookedValue: "3.00",
            cumulativeQuantity: 3,
            cumulativeValue: "3.000000",
            cumulativeBookedValue: "3.00",
          },
          /do not reconcile to sack state/,
        ],
        [
          "UPDATE vouchers SET deleted_at=now() FROM retail_stock_operations o WHERE o.id=$1 AND $2::jsonb IS NOT NULL AND vouchers.id=(o.metadata->>'voucherId')::int",
          {},
          /journal is missing, reversed or inconsistent/,
        ],
      ];
      for (const [change, value, refusal] of altered) {
        await w.client.query("SAVEPOINT altered");
        await w.q(change, [first.operationId, JSON.stringify(value)]);
        await expect(rest()).rejects.toThrow(refusal);
        await w.client.query("ROLLBACK TO SAVEPOINT altered");
      }
      expect(await stockAt(w, f.mainId, variantId)).toMatchObject({ quantity: 4 });

      expect(await rest()).toMatchObject({ movedQuantity: 6, remainingQuantity: 0, cumulativeBookedValue: "10.00" });
      expect(await stockAt(w, f.mainId, variantId)).toMatchObject({ quantity: 10, average: 1 });
    }));

  it("is refused outside a USD retail company and for more item rows than one request may move", () =>
    withFactoryWorld(async (w) => {
      const actor = { userId: w.userId, username: w.username };
      const send = (sacks: unknown[]) =>
        offloadSubmittedSacks(
          w.companyId,
          { companyId: w.companyId, idempotencyKey: `${w.tag}-refused`, toLocationId: w.locationId, sacks },
          actor
        );
      await expect(send([{ sackId: 1, expectedVersion: 0, mode: "all" }])).rejects.toThrow(/USD Retail company/);
      const lines = Array.from({ length: 25_001 }, (_, index) => ({ variantId: index + 1, quantity: 1 }));
      const partial = (sackId: number) => ({ sackId, expectedVersion: 0, mode: "partial", lines });
      await expect(send([partial(1), partial(2)])).rejects.toThrow(/Too many partial item rows/);
    }));
});
