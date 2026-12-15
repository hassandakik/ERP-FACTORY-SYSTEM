import type { PoolClient } from "pg";
import { z } from "zod";
import { itemKey, quantityPattern, quote, sumDraft } from "../../../shared/salesTransferDraft";
import { DraftError, draftOptions, inventoryRows, type DraftScope } from "./draftCatalog";
import { appendSalesTransferTx, type DraftCommand } from "./orderHistory.mjs";

const id = z.number().int().positive().max(2147483647);
export const draftInput = {
  body: z.strictObject({
    source: id,
    properties: id,
    destination: id,
    entire: id.nullable(),
    supplier: id,
    id: z.uuid(),
    requestKey: z.uuid(),
    version: z.number().int().min(0).max(2147483646),
    date: z.iso.date(),
    note: z.string().trim().max(500),
    lines: z
      .array(
        z.strictObject({
          locationId: id,
          itemId: id,
          quantity: z.string().regex(quantityPattern),
          available: z.string().regex(quantityPattern),
          value: z
            .string()
            .regex(/^\d{1,18}\.\d{2}$/)
            .nullable(),
        }),
      )
      .min(1),
  }),
};
type Input = z.infer<typeof draftInput.body>;

async function authorizeOrder(tx: PoolClient, scope: DraftScope, input: Input) {
  const {
    rows: [order],
  } = await tx.query<{ number: string; owned: boolean }>(
    `
    SELECT o.order_number AS number, ($3 OR r.actor_id=$4) AND
      ($5::int IS NULL OR NOT EXISTS (SELECT FROM sales_transfer_lines l WHERE l.order_id=o.id
        AND l.version=(SELECT max(version) FROM sales_transfer_revisions WHERE order_id=o.id)
        AND l.location_id<>$5)) AS owned
    FROM sales_transfer_orders o JOIN sales_transfer_revisions r ON r.order_id=o.id AND r.version=1
    WHERE o.id=$1 AND o.source_company_id=$2 AND o.properties_company_id=$6
      AND o.destination_company_id=$7 AND o.entire_location_id IS NOT DISTINCT FROM $8::int
    FOR UPDATE OF o`,
    [
      input.id,
      scope.source,
      scope.privileged,
      scope.userId,
      scope.locationId,
      input.properties,
      input.destination,
      input.entire,
    ],
  );
  if ((input.version > 0 && !order) || (order && !order.owned)) throw new DraftError("Draft unavailable.");
  return order?.number ?? "ST-" + input.id.slice(0, 13).replace("-", "").toUpperCase();
}

async function currentLines(tx: PoolClient, scope: DraftScope, input: Input) {
  const locations = [...new Set(input.lines.map((l) => l.locationId))];
  if (input.entire && (locations.length !== 1 || locations[0] !== input.entire))
    throw new DraftError("Select only the entire source location.");
  const inventory = await inventoryRows(tx, scope, locations);
  const stock = new Map(inventory.map((row) => [itemKey(row), row]));
  const lines = input.lines.map((line) => {
    const key = itemKey(line);
    const row = stock.get(key);
    if (!row || !stock.delete(key)) throw new DraftError("Stock is unavailable or repeated. Refresh inventory.");
    if (
      line.available !== row.available ||
      line.value !== (scope.costs ? row.value : null) ||
      (input.entire && line.quantity !== row.available)
    )
      throw new DraftError("Stock changed. Refresh inventory and review the quantities.");
    const cost = quote(row, line.quantity);
    if (!cost?.amount || !cost.rate) throw new DraftError("Check available quantity and item cost.");
    return {
      location_id: row.locationId,
      stock_item_id: row.itemId,
      quantity: line.quantity,
      average_rate: cost.rate,
      relieved_value: cost.amount,
    };
  });
  if (input.entire && [...stock.values()].some((s) => Number(s.available) > 0))
    throw new DraftError("The location now has additional stock. Refresh and review all items.");
  return lines.sort((a, b) => a.location_id - b.location_id || a.stock_item_id - b.stock_item_id);
}

export async function saveDraft(tx: PoolClient, scope: DraftScope, input: Input) {
  if (scope.source !== input.source) throw new DraftError("The active company changed. Reopen the order.");
  const options = await draftOptions(tx, scope);
  if (
    !options.properties.some((p) => p.id === input.properties) ||
    !options.destinations.some((d) => d.id === input.destination) ||
    !options.suppliers.some((s) => s.id === input.supplier)
  )
    throw new DraftError("Choose an accessible Properties company, ERP destination and active supplier.");
  const number = await authorizeOrder(tx, scope, input);
  const lines = await currentLines(tx, scope, input);
  const {
    rows: [basis],
  } = await tx.query<{ active: boolean }>(
    `SELECT EXISTS(SELECT FROM gl_inventory_cutovers
    WHERE company_id=$1 AND status='ACTIVE' AND effective_from<=$2::date) AS active`,
    [scope.source, input.date],
  );
  const command: DraftCommand = {
    action: "save",
    orderId: input.id,
    expectedVersion: input.version,
    requestKey: input.requestKey,
    actorId: scope.userId,
    effectiveDate: input.date,
    reason: input.note || "Sales transfer draft",
    basis: basis.active ? "perpetual" : "periodic",
    supplierId: input.supplier,
    lines,
    charges: [],
    goodsValue: sumDraft(
      lines.map((l) => l.relieved_value),
      2,
    ),
    route: {
      number,
      source: scope.source,
      properties: input.properties,
      destination: input.destination,
      entireLocationId: input.entire,
      currency: options.currency,
    },
  };
  const saved = await appendSalesTransferTx(tx, command, {
    authorize: (_, cmd) => cmd.action === "save" && cmd.actorId === scope.userId && cmd.route.source === scope.source,
  });
  return { ...saved, number, id: input.id, savedValue: options.canReview ? command.goodsValue : null };
}
