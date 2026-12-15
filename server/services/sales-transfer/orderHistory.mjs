import { createHash } from "node:crypto";

// Internal pg transaction adapter. Never open a second connection while linking a posting.
const states = { save: "draft", confirm: "properties_otw", resell: "destination_otw",
  receive: "received", reverse: "reversed" };

function digest(command) {
  const stable = JSON.stringify(command, (_, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
    }
    return value;
  });
  return createHash("sha256").update(stable).digest("hex");
}

function requireScales(command) {
  const exact = (value, scale) => {
    const str = String(value);
    if (!/^-?[0-9]+(?:[.][0-9]+)?$/.test(str) || (str.split(".")[1]?.length ?? 0) > scale ||
        (typeof value !== "string" && !Number.isSafeInteger(value))) {
      throw new Error("Use exact decimal strings within the sales transfer scale");
    }
  };
  exact(command.goodsValue, 2);
  for (const line of command.lines) {
    exact(line.quantity, 3);
    exact(line.average_rate, 7);
    exact(line.relieved_value, 2);
  }
  for (const charge of command.charges) exact(charge.amount, 2);
}

async function lockOrder(tx, command) {
  const { orderId, route, expectedVersion, action } = command;
  // Serialize even the first save, before a row exists.
  const { rows: [lock] } = await tx.query(
    "SELECT pg_current_xact_id()::text AS xid, pg_advisory_xact_lock(hashtextextended($1::uuid::text, 82085))",
    [orderId]);
  const { rows: [current] } = await tx.query("SELECT pg_current_xact_id()::text AS xid");
  if (lock.xid !== current.xid) throw new Error("Sales transfer requires an open transaction");
  if (action === "save" && expectedVersion === 0) {
    await tx.query(`INSERT INTO sales_transfer_orders
      (id,source_company_id,properties_company_id,destination_company_id,order_number,entire_location_id,currency)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
    [orderId, route.source, route.properties, route.destination, route.number, route.entireLocationId, route.currency]);
  }
  const { rows: [header] } = await tx.query(
    "SELECT * FROM sales_transfer_orders WHERE id=$1 AND source_company_id=$2 FOR UPDATE",
    [orderId, route.source]);
  if (!header || header.properties_company_id !== route.properties ||
      header.destination_company_id !== route.destination || header.currency !== route.currency ||
      header.order_number !== route.number || header.entire_location_id !== (route.entireLocationId ?? null)) {
    throw new Error("Sales transfer route changed or unavailable");
  }
}

async function appendDetails(tx, command, version, links) {
  const args = [command.orderId, version];
  await tx.query(`INSERT INTO sales_transfer_lines
    (order_id,version,location_id,stock_item_id,properties_item_id,destination_item_id,quantity,average_rate,relieved_value)
    SELECT $1,$2,location_id,stock_item_id,properties_item_id,destination_item_id,quantity,average_rate,relieved_value
    FROM jsonb_to_recordset($3) AS l(location_id int,stock_item_id int,properties_item_id int,destination_item_id int,
      quantity numeric,average_rate numeric,relieved_value numeric)`, [...args, JSON.stringify(command.lines)]);
  await tx.query(`INSERT INTO sales_transfer_charges (order_id,version,charge_id,stage,account_id,amount,narration)
    SELECT $1,$2,charge_id,stage,account_id,amount,narration FROM jsonb_to_recordset($3)
    AS c(charge_id uuid,stage text,account_id int,amount numeric,narration text)`,
  [...args, JSON.stringify(command.charges)]);
  await tx.query(`INSERT INTO sales_transfer_links
    (order_id,version,stage,voucher_id,po_id,trade_id,receipt_id,movement_id)
    SELECT $1,$2,stage,voucher_id,po_id,trade_id,receipt_id,movement_id FROM jsonb_to_recordset($3)
    AS d(stage text,voucher_id int,po_id int,trade_id int,receipt_id bigint,movement_id bigint)`,
  [...args, JSON.stringify(links)]);
}

// The caller supplies trusted actor, scoped transaction, permission check and posting callback.
// A throw must abort the enclosing transaction. Use the same command for Excel and direct delivery.
export async function appendSalesTransferTx(tx, command, { authorize, post }) {
  if (await authorize(tx, command) !== true) throw new Error("Sales transfer access denied");
  const { orderId, action, expectedVersion, requestKey } = command;
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
      !(Object.hasOwn(states, action) || action === "revise") ||
      !Array.isArray(command.lines) || !Array.isArray(command.charges)) {
    throw new Error("Invalid sales transfer command");
  }
  requireScales(command);
  await lockOrder(tx, command);
  const hash = digest(command);
  const { rows: [existing] } = await tx.query(
    "SELECT version,state,request_hash FROM sales_transfer_revisions WHERE order_id=$1 AND request_key=$2",
    [orderId, requestKey]);
  if (existing) {
    if (hash !== existing.request_hash) throw new Error("Conflicting sales transfer retry");
    return { version: existing.version, state: existing.state, replayed: true };
  }
  const { rows: [prior] } = await tx.query(
    "SELECT version,state FROM sales_transfer_revisions WHERE order_id=$1 ORDER BY version DESC LIMIT 1", [orderId]);
  if ((prior?.version ?? 0) !== expectedVersion) throw new Error("Stale sales transfer version");
  const version = expectedVersion + 1;
  const state = action === "revise" ? prior?.state : states[action];
  const links = action === "save" ? [] : await post(tx, command, version);
  if (!Array.isArray(links)) throw new Error("Expected sales transfer document links");
  await appendDetails(tx, command, version, links);
  await tx.query(`INSERT INTO sales_transfer_revisions
    (order_id,version,action,state,supplier_id,effective_date,inventory_basis,goods_value,request_key,request_hash,actor_id,reason)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
  [orderId, version, action, state, command.supplierId, command.effectiveDate, command.basis,
    command.goodsValue, requestKey, hash, command.actorId, command.reason]);
  return { version, state, replayed: false };
}

// Read one consistent snapshot. Only include document links known by the requested version.
export async function readSalesTransferTx(tx, sourceId, orderId, version = null) {
  const { rows } = await tx.query(`SELECT to_jsonb(o) AS route, to_jsonb(r) ||
      jsonb_build_object('goods_value',r.goods_value::text) AS revision,
      (SELECT jsonb_agg(to_jsonb(l) || jsonb_build_object('quantity',l.quantity::text,
         'average_rate',l.average_rate::text,'relieved_value',l.relieved_value::text) ORDER BY location_id,stock_item_id)
         FROM sales_transfer_lines l WHERE l.order_id=o.id AND l.version=r.version) AS lines,
      coalesce((SELECT jsonb_agg(to_jsonb(c) || jsonb_build_object('amount',c.amount::text) ORDER BY charge_id)
         FROM sales_transfer_charges c WHERE c.order_id=o.id AND c.version=r.version),'[]') AS charges,
      coalesce((SELECT jsonb_agg(to_jsonb(d) || jsonb_build_object('movement_id',d.movement_id::text,
         'receipt_id',d.receipt_id::text) ORDER BY version,stage,po_id,voucher_id,movement_id)
         FROM sales_transfer_links d WHERE d.order_id=o.id AND d.version<=r.version),'[]') AS links
    FROM sales_transfer_orders o JOIN sales_transfer_revisions r ON r.order_id=o.id
    WHERE o.source_company_id=$1 AND o.id=$2 AND ($3::int IS NULL OR r.version=$3)
    ORDER BY r.version DESC LIMIT 1`, [sourceId, orderId, version]);
  return rows[0] ?? null;
}
