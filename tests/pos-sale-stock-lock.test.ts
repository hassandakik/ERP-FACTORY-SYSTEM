/**
 * The authoritative POS stock check (server/services/pos/deductSaleInventory.ts):
 * inside the sale transaction the inventory row is locked and re-read, and a
 * sale larger than the locked quantity is refused unless the session may sell
 * negative stock.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { lockAndDeductInventoryForSaleItems } from "../server/services/pos/deductSaleInventory";

async function shelf(world: FactoryWorld, quantity: number) {
  const stockItemId = await world.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2::text, $2::text, 'PCS') RETURNING id`,
    [world.companyId, `NEG${world.tag}`.slice(0, 30)]
  );
  await world.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4::numeric, 2, $4::numeric * 2)`,
    [world.companyId, world.locationId, stockItemId, quantity]
  );
  return stockItemId;
}

function sale(world: FactoryWorld, stockItemId: number, saleQty: number, canSellNegativeStock: boolean) {
  return db.transaction((tx) =>
    lockAndDeductInventoryForSaleItems(tx, {
      locationId: world.locationId,
      companyId: world.companyId,
      canSellNegativeStock,
      lines: [
        {
          validatedItem: {
            item: { stockItemId, quantity: saleQty, rate: 5 },
            inventoryRecord: {
              id: 0,
              locationId: world.locationId,
              stockItemId,
              quantity: "1",
              averageRate: "2",
              itemName: "Last unit",
            },
            currentQty: 1,
            saleQty,
            newQty: 1 - saleQty,
            currentRate: 2,
          },
        },
      ],
    })
  );
}

const onHand = async (world: FactoryWorld, stockItemId: number) =>
  Number(
    (
      await world.q(`SELECT quantity FROM inventory WHERE stock_item_id = $1 AND location_id = $2`, [
        stockItemId,
        world.locationId,
      ])
    )[0].quantity
  );

describe("POS sale stock lock", () => {
  it("refuses to sell more than the locked quantity without the negative-stock permission", async () => {
    await withFactoryWorld(async (world) => {
      const stockItemId = await shelf(world, 1);
      await expect(sale(world, stockItemId, 2, false)).rejects.toThrow(
        /Not enough stock .* Available: 1, requested: 2/
      );
      expect(await onHand(world, stockItemId)).toBe(1);
    });
  });

  it("sells into negative stock when the session is allowed to", async () => {
    await withFactoryWorld(async (world) => {
      const stockItemId = await shelf(world, 1);
      await sale(world, stockItemId, 2, true);
      expect(await onHand(world, stockItemId)).toBe(-1);
    });
  });
});
