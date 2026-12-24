/** Stock items with deliberately awkward balances at one or more locations, for the many-line save suites. */
import type { FactoryWorld } from "./rolledBackFactoryApp";

export interface Shelf {
  quantity: string;
  rate: string;
  value: string;
  /** Quantity of a shortage layer already recorded for the row. */
  layer?: string;
}

/** Ordinary stock, a rate that does not divide, a residual value, an empty row, a short row and a stale layer. */
export const SHELVES: readonly Shelf[] = [
  { quantity: "100", rate: "2.5", value: "250.00" },
  { quantity: "7", rate: "1.4285714", value: "10.00" },
  { quantity: "3", rate: "3.3333333", value: "10.00" },
  { quantity: "0", rate: "4.25", value: "0.00" },
  { quantity: "-2", rate: "6", value: "-12.00", layer: "2" },
  { quantity: "9.5", rate: "11.1", value: "105.45", layer: "1" },
  { quantity: "1", rate: "0", value: "0.00" },
  { quantity: "0", rate: "5", value: "0.03" },
];

type Seeder = Pick<FactoryWorld, "one" | "q" | "companyId">;

export async function putOnShelf(w: Seeder, locationId: number, stockItemId: number, shelf: Shelf) {
  await w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [w.companyId, locationId, stockItemId, shelf.quantity, shelf.rate, shelf.value]
  );
  if (!shelf.layer) return;
  await w.q(
    `INSERT INTO inventory_negative_layers (company_id, location_id, stock_item_id, qty, provisional_rate, source_voucher_type)
     VALUES ($1, $2, $3, $4, $5, 'earlier')`,
    [w.companyId, locationId, stockItemId, shelf.layer, shelf.rate]
  );
}

/** `count` stock items named I0, I1, ... */
export async function addStockItems(w: Seeder, count: number) {
  const ids: number[] = [];
  for (let index = 0; index < count; index += 1) {
    ids.push(
      await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom, selling_price) VALUES ($1, $2, $3, 'PCS', $4) RETURNING id`,
        [w.companyId, `I${index}`, `Item ${index}`, (index + 1).toFixed(2)]
      )
    );
  }
  return { ids, names: new Map(ids.map((id, index) => [id, `I${index}`])) };
}

export async function addLocation(w: Seeder, name: string) {
  return w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, $3) RETURNING id`, [
    w.companyId,
    `L-${w.companyId}-${name}`,
    name,
  ]);
}

/** Turns perpetual inventory on, so every save also posts its stock journals. */
export async function startPerpetualInventory(w: Seeder) {
  await w.q(
    `INSERT INTO gl_inventory_cutovers (company_id, effective_from, opening_plan, applied_by)
     VALUES ($1, '2026-01-01', '{}'::jsonb, 'test')`,
    [w.companyId]
  );
}
