/**
 * What a stock save left behind, as comparable rows: every table a POS sale,
 * stock transfer, offload toggle or linked receipt writes, in insertion order,
 * with ids replaced by stable names so two runs of the same save compare equal
 * whatever the sequences were at.
 */
type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export interface StockSaveNames {
  companyId: number;
  /** Location id -> name. */
  locations: ReadonlyMap<number, string>;
  /** Stock item id -> name. */
  items: ReadonlyMap<number, string>;
}

const compact = (row: Record<string, unknown>) =>
  Object.entries(row)
    .map(([key, value]) => `${key}=${value === null ? "-" : String(value)}`)
    .join(" ");

/** `movement` ids become their ordinal; keys keep only their shape. */
function keyShape(key: string, items: ReadonlyMap<number, string>): string {
  const item = (id: string) => items.get(Number(id)) ?? "?";
  return key
    .replace(/^pos-sale:\d+:rev0:issue:(\d+):/, (_all, id: string) => `pos-sale:#:rev0:issue:${item(id)}:`)
    .replace(
      /^stock-transfer:\d+:rev(\d+):(\w+):(\d+):\d+:\d+$/,
      (_all, rev: string, phase: string, id: string) => `stock-transfer:#:rev${rev}:${phase}:${item(id)}:#:#`
    )
    .replace(/^stock-transfer:\d+:(\d+):\d+:\d+/, (_all, id: string) => `stock-transfer:#:${item(id)}:#:#`)
    .replace(/^offload-optional:\d+:\d+:[^:]+:\d+$/, "offload-optional:#")
    .replace(/^ic-destination-receipt:\d+:(\d+)/, (_all, id: string) => `ic-destination-receipt:#:${item(id)}`);
}

export async function stockSaveSnapshot(q: Query, names: StockSaveNames) {
  const { companyId } = names;
  const label = (row: Record<string, unknown>) => {
    const out: Record<string, unknown> = { ...row };
    for (const key of ["location_id", "source_location_id", "destination_location_id"]) {
      if (out[key] != null) out[key] = names.locations.get(Number(out[key])) ?? "?";
    }
    if (out.stock_item_id != null) out.stock_item_id = names.items.get(Number(out.stock_item_id)) ?? "?";
    if (typeof out.idempotency_key === "string") out.idempotency_key = keyShape(out.idempotency_key, names.items);
    return out;
  };
  const read = async (text: string) => (await q(text, [companyId])).map(label);
  const lines = async (text: string) => (await read(text)).map(compact);

  const movements = await read(
    `SELECT id, stock_item_id, location_id, quantity_delta, unit_cost, movement_kind, source_type, idempotency_key,
            reversal_of_movement_id
       FROM canonical_stock_movements WHERE company_id = $1 ORDER BY id`
  );
  const ordinal = new Map(movements.map((row, index) => [Number(row.id), index + 1]));
  const withOrdinals = (rows: Record<string, unknown>[]) =>
    rows.map((row) =>
      compact({
        ...row,
        movement_ids: (row.movement_ids as unknown[]).map((id) => ordinal.get(Number(id)) ?? "?").join(","),
      })
    );

  return {
    inventory: await lines(
      `SELECT location_id, stock_item_id, quantity, average_rate, total_value FROM inventory
        WHERE company_id = $1 ORDER BY location_id, stock_item_id`
    ),
    negativeLayers: await lines(
      `SELECT location_id, stock_item_id, qty, provisional_rate, regexp_replace(source_voucher_type, '\\d+$', '#') AS source,
              source_voucher_id IS NOT NULL AS has_voucher
         FROM inventory_negative_layers WHERE company_id = $1 ORDER BY id`
    ),
    movements: movements.map((row) => compact({ ...row, id: ordinal.get(Number(row.id)) })),
    movementRequests: withOrdinals(
      await read(
        `SELECT idempotency_key, source_type, movement_ids FROM canonical_stock_movement_requests
          WHERE company_id = $1 ORDER BY id`
      )
    ),
    movementAudit: withOrdinals(
      await read(
        `SELECT idempotency_key, source_type, movement_ids, quantity, value, actor_user_id IS NOT NULL AS has_actor,
                reason
           FROM canonical_stock_movement_audit WHERE company_id = $1 ORDER BY id`
      )
    ),
    salesItems: await lines(
      `SELECT si.stock_item_id, si.quantity, si.selling_price, si.cost_price, si.total_sales, si.total_cost, si.profit,
              si.configured_price, si.value_moved
         FROM sales_items si JOIN vouchers v ON v.id = si.voucher_id WHERE v.company_id = $1 ORDER BY si.id`
    ),
    transferItems: await lines(
      `SELECT ti.stock_item_id, ti.source_location_id, ti.quantity, ti.rate, ti.total_amount, ti.value_moved
         FROM stock_transfer_items ti JOIN stock_transfer_vouchers t ON t.id = ti.transfer_id
         JOIN vouchers v ON v.id = t.voucher_id WHERE v.company_id = $1 ORDER BY ti.id`
    ),
    offloadItems: await lines(
      `SELECT oi.stock_item_id, oi.quantity, oi.rate, oi.total_value, oi.value_moved, oi.cogs_variance
         FROM container_offload_items oi JOIN container_offloads o ON o.id = oi.offload_id
         JOIN containers c ON c.id = o.container_id WHERE c.company_id = $1 ORDER BY oi.id`
    ),
    vouchers: await lines(
      `SELECT voucher_type, voucher_date, total_amount, optional,
              regexp_replace(regexp_replace(voucher_number, ':[0-9a-f]{8}$|^IC[0-9A-Z]{8,}(?=-)', ''), '\\d+', '#', 'g') AS number
         FROM vouchers WHERE company_id = $1 ORDER BY id`
    ),
    entries: await lines(
      `SELECT split_part(la.code, '-', 1) AS code, ve.debit_amount, ve.credit_amount FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
         LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id WHERE v.company_id = $1 ORDER BY ve.id`
    ),
    audit: await lines(
      `SELECT action, table_name, regexp_replace(changes->'items'->>'new', '"stockItemId":\\s?\\d+', '"stockItemId":#', 'g')
              AS items
         FROM audit_log WHERE company_id = $1 AND table_name IN ('vouchers', 'stock_transfer_vouchers', 'container_offloads')
        ORDER BY id`
    ),
  };
}
